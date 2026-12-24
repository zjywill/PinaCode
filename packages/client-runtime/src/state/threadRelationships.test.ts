import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type PullRequestFollowUp } from "@t3tools/contracts/threadPullRequest";
import { describe, expect, it } from "vite-plus/test";

import * as DateTime from "effect/DateTime";
import { presentThreadShell } from "./models.ts";
import { v2ThreadShell } from "./orchestrationV2TestFixtures.ts";

import {
  deriveThreadRelationshipGraph,
  groupDelegationList,
  immediateThreadRelationships,
  resolveMergeBackTargetThreadId,
  selectLatestSubagentsByChildThread,
  threadRelationshipRowStatus,
} from "./threadRelationships.ts";

describe("thread relationships", () => {
  it("groups independent sessions without hiding filtered parents' children or changing watches", () => {
    const environment = EnvironmentId.make("local");
    const shell = (id: string, parent: string | null = null) =>
      presentThreadShell(environment, {
        ...v2ThreadShell,
        id: ThreadId.make(id),
        lineage: {
          rootThreadId: ThreadId.make(parent ?? id),
          parentThreadId: parent === null ? null : ThreadId.make(parent),
          relationshipToParent: parent === null ? null : "delegation",
        },
      });
    const child = shell("child", "parent");
    const sibling = shell("sibling", "parent");
    const otherEnvironmentChild = {
      ...shell("child", "parent"),
      environmentId: EnvironmentId.make("remote"),
    };
    const parent = {
      ...shell("parent"),
      pullRequests: [
        {
          host: "github.com",
          repository: "owner/repo",
          number: 1,
          url: "https://github.com/owner/repo/pull/1",
          source: "agent" as const,
          linkedAt: "2026-06-20T00:00:00.000Z",
          snapshot: null,
          stack: null,
          watch: {
            startedAt: "2026-06-20T00:00:00.000Z",
            headSha: "head",
            failedChecks: [],
            passed: true,
            passedChecks: ["test"],
            remarksThrough: "2026-06-20T00:00:00.000Z",
            remarkIds: [],
            conflicting: false,
            wakes: 0,
            followUp: {
              issueUrl: "https://github.com/owner/repo/issues/2",
              childThreadId: child.id,
              phase: "waiting-approval" as PullRequestFollowUp["phase"],
              blockers: ["Independent approval required"],
            },
          },
        },
      ],
    };
    const threads = [child, otherEnvironmentChild, parent, sibling];
    const group = (items = threads, collapsed = new Set<string>()) =>
      groupDelegationList({ items, threadOf: (thread) => thread, threads, collapsed });
    const opened = group();
    expect(opened.items.map((thread) => `${thread.environmentId}:${thread.id}`)).toEqual([
      "remote:child",
      "local:parent",
      "local:child",
      "local:sibling",
    ]);
    expect(opened.rows.get("local:parent")).toMatchObject({
      childCount: 2,
      activeCount: 2,
      blockedCount: 1,
    });
    expect(opened.rows.get("local:child")).toMatchObject({
      depth: 1,
      continuations: [true],
      progress: "Waiting for approval",
      detail: "Independent approval required",
    });
    expect(opened.rows.get("local:sibling")).toMatchObject({ continuations: [false] });
    const grandchild = shell("grandchild", "child");
    const nested = group([parent, child, grandchild, sibling]);
    expect(nested.rows.get("local:grandchild")).toMatchObject({
      depth: 2,
      continuations: [true, false],
    });
    expect(group([parent, child, grandchild]).rows.get("local:grandchild")).toMatchObject({
      continuations: [false, false],
    });
    const collapsed = new Set(["local:parent"]);
    expect(group(threads, collapsed).items).toEqual([otherEnvironmentChild, parent]);
    const separatedItems = [child, "shelf", parent];
    const separated = groupDelegationList({
      items: separatedItems,
      threadOf: (item) => (typeof item === "string" ? undefined : item),
      threads,
      collapsed,
    });
    expect(separated.items).toEqual(separatedItems);
    expect(separated.rows.get("local:child")?.depth).toBe(0);
    expect(group([parent], collapsed).rows.get("local:parent")).toMatchObject({
      childCount: 0,
      taskCount: 2,
      activeCount: 2,
      blockedCount: 1,
    });
    expect(group([child], collapsed).rows.get("local:child")).toMatchObject({
      depth: 0,
      progress: "Waiting for approval",
    });
    expect(parent.pullRequests[0]!.watch.followUp.phase).toBe("waiting-approval");
    parent.pullRequests[0]!.watch.followUp.phase = "awaiting-acceptance";
    parent.pullRequests[0]!.watch.followUp.blockers = [];
    expect(group().rows.get("local:parent")).toMatchObject({ activeCount: 2, blockedCount: 0 });
    expect(group().rows.get("local:child")?.progress).toBe("Awaiting coordinator acceptance");
    parent.pullRequests[0]!.watch.followUp.phase = "unreadable";
    expect(group().rows.get("local:child")?.progress).toBe("Unable to verify");
    expect(group().rows.get("local:parent")?.blockedCount).toBe(1);
    const { watch, ...link } = parent.pullRequests[0]!;
    watch.followUp.phase = "paused";
    threads[2] = { ...parent, pullRequests: [{ ...link, endedWatch: watch }] };
    expect(group().rows.get("local:child")?.progress).toBe("Paused");
    expect(group().rows.get("local:parent")).toMatchObject({ activeCount: 2, blockedCount: 1 });
    watch.followUp.blockers = ["Comment-only wake limit reached"];
    threads[2] = {
      ...parent,
      pullRequests: [{ ...link, endedWatch: { ...watch, endReason: "stopped" } }],
    };
    expect(group().rows.get("local:child")).toMatchObject({
      progress: "Stopped",
      detail: "Comment-only wake limit reached",
    });
    expect(group().rows.get("local:parent")).toMatchObject({ activeCount: 1, blockedCount: 0 });
    watch.followUp.phase = "waiting-ci";
    watch.followUp.blockers = ["CI pending"];
    threads[2] = {
      ...parent,
      pullRequests: [{ ...link, endedWatch: { ...watch, endReason: "merged" } }],
    };
    expect(group().rows.get("local:child")).toMatchObject({
      progress: "Merged",
      detail: "CI pending",
    });
  });

  it.each([
    ["running", "completed"],
    ["completed", "running"],
  ])("keeps parent %s independent of child %s", (parentStatus, childStatus) => {
    const parent = ThreadId.make("parent");
    const child = ThreadId.make("child");
    const graph = deriveThreadRelationshipGraph({
      threads: [
        {
          id: parent,
          activityRunStatus: parentStatus,
          status: "cancelled",
          lineage: { parentThreadId: null },
        },
        {
          id: child,
          activityRunStatus: childStatus,
          lineage: { parentThreadId: parent, relationshipToParent: "fork" },
        },
      ] as never,
      projection: null,
    });
    expect(threadRelationshipRowStatus(graph, immediateThreadRelationships(graph, child)[0]!)).toBe(
      parentStatus,
    );
    expect(
      threadRelationshipRowStatus(graph, immediateThreadRelationships(graph, parent)[0]!),
    ).toBe(childStatus);
  });

  it("does not label a missing parent with its child's running status", () => {
    const parent = ThreadId.make("missing-parent");
    const child = ThreadId.make("child");
    const graph = deriveThreadRelationshipGraph({
      threads: [
        {
          id: child,
          status: "running",
          lineage: { parentThreadId: parent, relationshipToParent: "subagent" },
        },
      ] as never,
      projection: null,
    });
    expect(
      threadRelationshipRowStatus(graph, immediateThreadRelationships(graph, child)[0]!),
    ).toBeNull();
  });

  it.each(["fork", "subagent", "delegation"] as const)(
    "keeps the parent edge of an opened %s omitted from the shell",
    (relationshipToParent) => {
      const parent = ThreadId.make("parent");
      const child = ThreadId.make("omitted-child");
      const projection = {
        thread: {
          id: child,
          forkedFrom:
            relationshipToParent === "fork"
              ? { type: "run", threadId: parent, runId: "source-run" }
              : null,
          lineage: { rootThreadId: parent, parentThreadId: parent, relationshipToParent },
        },
        subagents: [],
        contextTransfers: [],
      } as never;
      const graph = deriveThreadRelationshipGraph({ threads: [], projection });
      expect(immediateThreadRelationships(graph, child)).toEqual([
        expect.objectContaining({
          threadId: parent,
          edge: expect.objectContaining({
            sourceThreadId: parent,
            targetThreadId: child,
            kind: relationshipToParent,
          }),
        }),
      ]);
      expect(resolveMergeBackTargetThreadId(projection)).toBe(
        relationshipToParent === "fork" ? parent : null,
      );
    },
  );

  it("combines subagent and transfer edges with archived shell state", () => {
    const parent = ThreadId.make("thread-parent");
    const child = ThreadId.make("thread-child");
    const transferTarget = ThreadId.make("thread-transfer");
    const graph = deriveThreadRelationshipGraph({
      threads: [
        {
          id: parent,
          title: "Parent",
          status: "completed",
          archivedAt: null,
          forkedFrom: null,
          lineage: { rootThreadId: parent, parentThreadId: null, relationshipToParent: null },
        },
        {
          id: child,
          title: "Subagent",
          status: "completed",
          archivedAt: "2026-06-24T00:00:00.000Z",
          forkedFrom: null,
          lineage: {
            rootThreadId: parent,
            parentThreadId: parent,
            relationshipToParent: "subagent",
          },
        },
      ] as never,
      projection: {
        thread: { id: parent },
        subagents: [{ childThreadId: child, status: "completed" }],
        contextTransfers: [
          {
            sourceThreadId: child,
            targetThreadId: transferTarget,
            status: "completed",
          },
        ],
      } as never,
    });

    expect(graph.nodes.get(child)?.thread?.archivedAt).not.toBeNull();
    expect(graph.nodes.get(transferTarget)?.missing).toBe(true);
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceThreadId: parent,
          targetThreadId: child,
          kind: "subagent",
        }),
        expect.objectContaining({
          sourceThreadId: child,
          targetThreadId: transferTarget,
          kind: "transfer",
        }),
      ]),
    );
  });

  it("resolves merge-back only for forks and prefers the recorded fork source", () => {
    const source = ThreadId.make("thread-source");
    const fallbackParent = ThreadId.make("thread-parent");
    const fork = ThreadId.make("thread-fork");

    expect(
      resolveMergeBackTargetThreadId({
        thread: {
          id: fork,
          forkedFrom: { type: "run", threadId: source, runId: "run-source" },
          lineage: {
            rootThreadId: source,
            parentThreadId: fallbackParent,
            relationshipToParent: "fork",
          },
        },
      } as never),
    ).toBe(source);
    expect(
      resolveMergeBackTargetThreadId({
        thread: {
          id: fork,
          forkedFrom: null,
          lineage: {
            rootThreadId: source,
            parentThreadId: fallbackParent,
            relationshipToParent: "fork",
          },
        },
      } as never),
    ).toBe(fallbackParent);
    expect(
      resolveMergeBackTargetThreadId({
        thread: {
          id: fork,
          forkedFrom: null,
          lineage: {
            rootThreadId: source,
            parentThreadId: fallbackParent,
            relationshipToParent: "subagent",
          },
        },
      } as never),
    ).toBeNull();
  });
});

const current = ThreadId.make("thread-current");

describe("web thread lineage ordering", () => {
  it("prefers a newer pending follow-up over a completed task, but keeps a running task over a queued follow-up stamped later", () => {
    const childA = ThreadId.make("thread-child-followup");
    const childB = ThreadId.make("thread-child-running");
    const earlier = DateTime.makeUnsafe("2026-06-01T10:00:00.000Z");
    const later = DateTime.makeUnsafe("2026-06-01T10:05:00.000Z");

    const selected = selectLatestSubagentsByChildThread([
      {
        id: "pending-after-completed",
        childThreadId: childA,
        status: "pending",
        startedAt: null,
        updatedAt: later,
      },
      {
        id: "completed-older",
        childThreadId: childA,
        status: "completed",
        startedAt: earlier,
        updatedAt: earlier,
      },
      {
        id: "queued-behind-running",
        childThreadId: childB,
        status: "pending",
        startedAt: later,
        updatedAt: later,
      },
      {
        id: "still-running",
        childThreadId: childB,
        status: "running",
        startedAt: earlier,
        updatedAt: earlier,
      },
    ]);

    expect(selected.get(childA)?.id).toBe("pending-after-completed");
    expect(selected.get(childB)?.id).toBe("still-running");

    const graph = deriveThreadRelationshipGraph({
      threads: [],
      projection: {
        thread: {
          id: current,
          forkedFrom: null,
          lineage: { rootThreadId: current, parentThreadId: null, relationshipToParent: null },
        },
        subagents: [
          {
            childThreadId: childA,
            status: "pending",
            startedAt: null,
            updatedAt: later,
          },
          {
            childThreadId: childA,
            status: "completed",
            startedAt: earlier,
            updatedAt: earlier,
          },
          {
            childThreadId: childB,
            status: "pending",
            startedAt: later,
            updatedAt: later,
          },
          {
            childThreadId: childB,
            status: "running",
            startedAt: earlier,
            updatedAt: earlier,
          },
        ],
        contextTransfers: [],
      } as never,
    });
    expect(graph.edges).toEqual([
      {
        sourceThreadId: current,
        targetThreadId: childA,
        kind: "subagent",
        status: "pending",
      },
      {
        sourceThreadId: current,
        targetThreadId: childB,
        kind: "subagent",
        status: "running",
      },
    ]);
  });
});
