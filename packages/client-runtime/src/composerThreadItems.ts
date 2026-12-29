import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { isPinaThread } from "@t3tools/contracts/pina";
import { type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type EnvironmentMachineKind,
  type ScopedProjectRef,
  type ScopedThreadRef,
} from "@t3tools/contracts/environment";

import {
  foldSearchQuery,
  rankSearchItems,
  scoreSearchTerms,
  scoreThreadSearch,
} from "@t3tools/shared/paletteSearch";
import { formatComposerProjectReference } from "@t3tools/shared/composerContextReferences";
import { fileBasename } from "@t3tools/shared/path";

import { scopedProjectKey } from "./environment/scoped.ts";
import { sortThreads } from "./state/threadSort.ts";
import type { EnvironmentProject, EnvironmentThreadShell } from "./state/models.ts";
import {
  filterWithoutMovedCopies,
  type ThreadOpenLedger,
  type ThreadSearchShell,
} from "./state/threadSearch.ts";
import { mSource, msg } from "gt-i18n";
import type { M } from "gt-i18n";

const COMPOSER_THREAD_RESULT_LIMIT = 5;

export type ComposerProjectCandidate = Pick<
  EnvironmentProject,
  "id" | "environmentId" | "title" | "workspaceRoot" | "archivedAt" | "isScratch"
>;

export function matchComposerProjectItems(input: {
  projects: ReadonlyArray<ComposerProjectCandidate>;
  environmentId: EnvironmentId;
  query: string;
}) {
  const query = foldSearchQuery(input.query);
  if (query.length === 0) return [];
  const exact: ComposerProjectCandidate[] = [];
  const partial: ComposerProjectCandidate[] = [];
  for (const project of input.projects) {
    if (project.environmentId !== input.environmentId || project.archivedAt || project.isScratch)
      continue;
    const title = foldSearchQuery(project.title);
    // Match the project's own folder; its parent folders are shared with every other project.
    const folder = foldSearchQuery(fileBasename(project.workspaceRoot));
    if (title === query || folder === query) exact.push(project);
    else if (title.includes(query) || folder.includes(query)) partial.push(project);
  }
  return exact
    .concat(partial)
    .slice(0, 5)
    .map((project) => ({
      id: `project:${project.environmentId}:${project.id}`,
      type: "path" as const,
      path: project.workspaceRoot,
      label: project.title,
      description: project.workspaceRoot,
    }));
}

export type ComposerThreadCandidate = ThreadSearchShell &
  Pick<EnvironmentThreadShell, "archivedAt" | "lineage" | "projectId" | "settledOverride"> &
  Partial<Pick<EnvironmentThreadShell, "delegatedFrom" | "handoff" | "movedFrom">>;

export interface ComposerThreadItem {
  readonly id: string;
  readonly type: "thread";
  readonly thread: ScopedThreadRef;
  readonly label: string;
  readonly description: string;
  /** Found only by allowing for a typo in the query. */
  readonly matchedByTypo: boolean;
}

/**
 * Threads to reference from the composer, matched and ranked like the command
 * palette, without subagent threads or other threads' side chats. The agent reads threads
 * on its own server and on the machines it links to, so candidates stay within those, and a
 * linked machine's threads say which machine they are on.
 */
export function matchComposerThreadItems(
  input: {
    shells: ReadonlyArray<ComposerThreadCandidate>;
    /** Pina browses unsettled project threads even before a search term is entered. */
    pinaProjects?: ReadonlyArray<
      Pick<EnvironmentProject, "environmentId" | "id" | "title" | "archivedAt">
    >;
    environmentId: EnvironmentId;
    /** The machines the composer's environment links to, by name. */
    linkedEnvironments: ReadonlyMap<EnvironmentId, string>;
    excludeThreadId: ThreadId | null;
    query: string;
    /** Recency is measured against this time. */
    now: number;
    /** This client's own opens, which rank like the palette's. */
    threadOpens: ThreadOpenLedger;
  },
  resolve: M = mSource,
): ComposerThreadItem[] {
  const query = foldSearchQuery(input.query);
  const { pinaProjects } = input;
  if (query.length === 0 && !pinaProjects) return [];
  const projectByKey =
    pinaProjects &&
    new Map(
      pinaProjects.map((project) => [
        scopedProjectKey({ environmentId: project.environmentId, projectId: project.id }),
        project,
      ]),
    );
  const projectTitle = (shell: ComposerThreadCandidate) =>
    projectByKey?.get(scopedProjectKey(shell))?.title;
  // Closing an unused side chat deletes it, so only one with a message is offered.
  const isOwnSideChat = (shell: ComposerThreadCandidate) =>
    shell.lineage.sideChat === true &&
    shell.environmentId === input.environmentId &&
    shell.lineage.parentThreadId === input.excludeThreadId &&
    shell.latestUserMessageAt !== null;
  const candidates = filterWithoutMovedCopies(
    input.shells,
    (shell) =>
      (shell.environmentId === input.environmentId ||
        input.linkedEnvironments.has(shell.environmentId)) &&
      !(shell.environmentId === input.environmentId && shell.id === input.excludeThreadId) &&
      shell.archivedAt === null &&
      shell.delegatedFrom == null &&
      (!pinaProjects ||
        (!isPinaThread(shell.id) &&
          projectByKey?.get(scopedProjectKey(shell))?.archivedAt == null &&
          (query.length > 0 || shell.settledOverride !== "settled"))) &&
      (isListedThreadLineage(shell.lineage) || (!pinaProjects && isOwnSideChat(shell))),
  );
  const score = (shell: ComposerThreadCandidate, options: { readonly typos: boolean }) =>
    scoreThreadSearch(query, input.threadOpens.subject(shell, projectTitle(shell)), input.now, {
      ...options,
      picks: false,
    });
  const matches =
    query.length === 0
      ? sortThreads(candidates, "updated_at")
      : rankSearchItems(candidates, score).map(({ item }) => item);
  if (pinaProjects && query) {
    matches.sort(
      (a, b) =>
        Number(foldSearchQuery(b.title) === query) - Number(foldSearchQuery(a.title) === query) ||
        Number(a.settledOverride === "settled") - Number(b.settledOverride === "settled"),
    );
  }
  const visible = matches.slice(0, COMPOSER_THREAD_RESULT_LIMIT);
  return visible.map((shell) => {
    const machine =
      shell.environmentId === input.environmentId
        ? undefined
        : input.linkedEnvironments.get(shell.environmentId);
    const title = projectTitle(shell);
    return {
      id: `thread:${shell.environmentId}:${shell.id}`,
      type: "thread",
      thread: { environmentId: shell.environmentId, threadId: shell.id },
      label: shell.title,
      description: title
        ? [title, machine].filter(Boolean).join(" · ")
        : isOwnSideChat(shell)
          ? resolve(msg("Side chat"))
          : machine === undefined
            ? resolve(msg({ context: "noun, search result type" })`Thread`)
            : resolve(msg`Thread on ${{ machine }}`),
      matchedByTypo: query.length > 0 && score(shell, { typos: false }) === null,
    };
  });
}

export interface ComposerProjectItem {
  readonly id: string;
  readonly type: "project";
  readonly project: ScopedProjectRef;
  readonly label: string;
  readonly description: string;
}

export function matchPinaProjectItems(
  projects: ReadonlyArray<
    Pick<
      EnvironmentProject,
      "environmentId" | "id" | "title" | "workspaceRoot" | "archivedAt" | "isScratch"
    >
  >,
  environmentId: EnvironmentId,
  linkedEnvironments: ReadonlyMap<EnvironmentId, string>,
  query: string,
  resolve: M = mSource,
): ComposerProjectItem[] {
  const search = foldSearchQuery(query);
  const candidates = projects
    .filter(
      (project) =>
        !project.isScratch &&
        project.archivedAt == null &&
        (project.environmentId === environmentId || linkedEnvironments.has(project.environmentId)),
    )
    .sort(
      (a, b) =>
        Number(b.environmentId === environmentId) - Number(a.environmentId === environmentId) ||
        a.title.localeCompare(b.title) ||
        a.workspaceRoot.localeCompare(b.workspaceRoot) ||
        a.environmentId.localeCompare(b.environmentId),
    );
  const matches = search
    ? rankSearchItems(candidates, (project, options) =>
        scoreSearchTerms(
          search,
          [
            project.title,
            project.workspaceRoot,
            linkedEnvironments.get(project.environmentId) ?? "",
          ],
          options,
        ),
      ).map(({ item }) => item)
    : candidates;
  return matches.slice(0, COMPOSER_THREAD_RESULT_LIMIT).map((project) => {
    const ref = { environmentId: project.environmentId, projectId: project.id };
    const machine =
      project.environmentId === environmentId
        ? undefined
        : linkedEnvironments.get(project.environmentId);
    return {
      id: `project:${scopedProjectKey(ref)}`,
      type: "project",
      project: ref,
      label: resolve(msg`New thread in ${{ project: project.title }}`),
      description: [machine, project.workspaceRoot].filter(Boolean).join(" · "),
    };
  });
}

export function composerProjectPrompt(item: ComposerProjectItem) {
  return `${formatComposerProjectReference(item.project, item.label)} `;
}

export interface ComposerEnvironmentCandidate {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind;
}

export interface ComposerEnvironmentItem {
  readonly id: string;
  readonly type: "environment";
  readonly environmentId: EnvironmentId;
  readonly machine: EnvironmentMachineKind;
  readonly label: string;
  readonly description: string;
}

/**
 * The machines the `@` picker offers, so the agent can link or work there: the client's paired
 * machines and those the composer's environment links to. The composer's own environment is
 * left out. Like threads, they need a query: bare `@` stays a file picker.
 */
export function matchComposerEnvironmentItems(
  input: {
    environments: ReadonlyArray<ComposerEnvironmentCandidate>;
    /** The machines the composer's environment links to, by name. */
    linkedEnvironments: ReadonlyMap<EnvironmentId, string>;
    environmentId: EnvironmentId;
    query: string;
  },
  resolve: M = mSource,
): ComposerEnvironmentItem[] {
  const query = foldSearchQuery(input.query);
  if (query.length === 0) return [];
  const paired = new Set(input.environments.map((environment) => environment.environmentId));
  const linkedOnly = Array.from(input.linkedEnvironments, ([environmentId, label]) => ({
    environmentId,
    label,
    machine: "server" as const,
  })).filter((environment) => !paired.has(environment.environmentId));
  return [...input.environments, ...linkedOnly]
    .filter(
      (environment) =>
        environment.environmentId !== input.environmentId &&
        foldSearchQuery(environment.label).includes(query),
    )
    .map((environment) => ({
      id: `environment:${environment.environmentId}`,
      type: "environment",
      environmentId: environment.environmentId,
      machine: environment.machine,
      label: environment.label,
      description: resolve(msg({ context: "noun, search result type" })`Machine`),
    }));
}
