import { ServerProvider } from "@t3tools/contracts/server";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { CLI_RELEASES_PAGE_URL } from "@t3tools/shared/cliRelease";
import * as Schema from "effect/Schema";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  canUpdateEnvironmentProvider,
  canMaintainEnvironment,
  findEnvironmentUpdate,
} from "./environment-maintenance";

const decodeProvider = Schema.decodeSync(ServerProvider);

afterEach(() => vi.unstubAllGlobals());

describe("environment maintenance access", () => {
  it("requires a connected authenticated session with operate permission", () => {
    const session = {
      authenticated: true,
      auth: {
        policy: "remote-reachable" as const,
        bootstrapMethods: [],
        sessionMethods: [],
        sessionCookieName: "session",
      },
      scopes: [AuthOrchestrationOperateScope],
    };
    expect(canMaintainEnvironment(session, true)).toBe(true);
    expect(canMaintainEnvironment(session, false)).toBe(false);
    expect(canMaintainEnvironment({ ...session, authenticated: false }, true)).toBe(false);
    expect(canMaintainEnvironment({ ...session, scopes: [] }, true)).toBe(false);
    const { scopes: _, ...legacy } = session;
    expect(canMaintainEnvironment(legacy, true)).toBe(false);
    expect(canMaintainEnvironment(null, true)).toBe(false);
  });

  it.each([
    { permissions: ["environment:maintain"], expected: true },
    { permissions: ["providers:manage"], expected: false },
  ] as const)(
    "honors exact permissions over legacy scopes: $permissions",
    ({ permissions, expected }) => {
      expect(
        canMaintainEnvironment(
          {
            authenticated: true,
            auth: {
              policy: "remote-reachable",
              bootstrapMethods: [],
              sessionMethods: [],
              sessionCookieName: "session",
              serverUpdateScope: "environment:maintain",
            },
            scopes: ["orchestration:operate"],
            permissions,
          },
          true,
        ),
      ).toBe(expected);
    },
  );
});

it("offers first installation only for a missing npm-installable Dim instance", () => {
  const provider = decodeProvider({
    instanceId: "local_dim",
    driver: "dim",
    enabled: true,
    installed: false,
    version: null,
    status: "error",
    auth: { status: "unknown" },
    checkedAt: "2026-11-14T00:00:00Z",
    models: [],
    versionAdvisory: {
      currentVersion: null,
      latestVersion: null,
      status: "unknown",
      checkedAt: null,
      message: null,
      canUpdate: true,
      updateCommand: "npm install -g dimcode-alpha@alpha",
    },
  });
  expect(canUpdateEnvironmentProvider(provider)).toBe(true);
  expect(
    canUpdateEnvironmentProvider({
      ...provider,
      driver: decodeProvider({ ...provider, driver: "acpRegistry" }).driver,
    }),
  ).toBe(false);
  expect(canUpdateEnvironmentProvider({ ...provider, versionAdvisory: undefined })).toBe(false);
  expect(
    canUpdateEnvironmentProvider({
      ...provider,
      updateState: {
        status: "queued",
        startedAt: null,
        finishedAt: null,
        message: null,
        output: null,
      },
    }),
  ).toBe(false);
});

describe("environment release checks", () => {
  const signal = new AbortController().signal;
  const feed = (...tags: ReadonlyArray<string>) =>
    new Response(
      `<feed><id>tag:github.com,2008:https://github.com/pingdotgg/t3code/releases</id>${tags
        .map((tag) => `<entry><id>tag:github.com,2008:Repository/1/${tag}</id></entry>`)
        .join("")}</feed>`,
    );

  it("keeps nightly and preview hosts on their channel without using the anonymous API quota", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === `${CLI_RELEASES_PAGE_URL}.atom`
          ? feed(
              "desktop-preview",
              "v1.0.0-preview.20260924.3",
              "v1.0.0-nightly.20260924.2",
              "v1.0.0",
              "v1.0.0-nightly.20260923.1",
            )
          : new Response(null, { status: 403 }),
      ),
    );
    expect(await findEnvironmentUpdate("1.0.0-nightly.20260923.1", signal)).toBe(
      "1.0.0-nightly.20260924.2",
    );
    expect(await findEnvironmentUpdate("1.0.0-nightly.20260924.2", signal)).toBeNull();
    expect(await findEnvironmentUpdate("1.0.0-preview.20260923.1", signal)).toBe(
      "1.0.0-preview.20260924.3",
    );
    expect(await findEnvironmentUpdate("1.0.0-preview.20260925.1", signal)).toBeNull();
  });
});
