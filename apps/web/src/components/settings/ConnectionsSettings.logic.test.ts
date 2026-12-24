import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import {
  desktopPairingEndpoints,
  isServerNetworkAccessible,
  resolveLocalVersionStatusLabel,
} from "./ConnectionsSettings.logic";
import { createAdvertisedEndpoint } from "@t3tools/shared/advertisedEndpoint";
import { describe, expect, it } from "vite-plus/test";
import {
  endpointDefaultPreferenceKey,
  selectPairingEndpoint,
  summarizeAuthorizedClients,
  type AccessClientSession as ServerClientSessionRecord,
  sortClientSessions as sortDesktopClientSessions,
} from "@t3tools/client-runtime/environment-access";

describe("isServerNetworkAccessible", () => {
  const served = [{ kind: "tailnet", httpBaseUrl: "https://host.example.ts.net:8443/" }] as const;
  it.each([
    { authPolicy: "remote-reachable", directEndpoints: undefined, expected: true },
    { authPolicy: "loopback-browser", directEndpoints: undefined, expected: false },
    { authPolicy: "loopback-browser", directEndpoints: served, expected: true },
  ] as const)("$authPolicy with $directEndpoints.length endpoints", (row) => {
    expect(isServerNetworkAccessible(row)).toBe(row.expected);
  });
});

it("pairs through the preferred reachable address independently of LAN sharing", () => {
  const make = (
    id: string,
    reachability: "loopback" | "lan" | "private-network" | "public",
    status: "available" | "unknown" | "unavailable" = "available",
  ) =>
    createAdvertisedEndpoint({
      id,
      label: id,
      reachability,
      status,
      httpBaseUrl: "https://example.test",
      isDefault: reachability === "lan",
      source: "desktop-addon",
      provider: { id: "test", label: "Test", kind: "private-network", isAddon: true },
    });
  const lan = make("desktop-lan:host", "lan");
  const serve = make("tailscale-magicdns:host", "private-network");
  const manual = make("manual:host", "public", "unknown");
  const routes = [
    make("loopback", "loopback"),
    lan,
    make("tailscale-ip:host", "private-network"),
    serve,
    manual,
  ];
  expect(desktopPairingEndpoints(routes, false)).toEqual([serve, manual]);
  expect(
    selectPairingEndpoint(
      desktopPairingEndpoints(routes, true),
      endpointDefaultPreferenceKey(serve),
    ),
  ).toEqual(serve);
  expect(selectPairingEndpoint(desktopPairingEndpoints(routes, true))).toEqual(lan);
  expect(desktopPairingEndpoints([{ ...serve, status: "unavailable" }], false)).toEqual([]);
});

describe("resolveLocalVersionStatusLabel", () => {
  const baseState: DesktopUpdateState = {
    enabled: true,
    channel: "latest",
    status: "up-to-date",
    currentVersion: "0.1.16",
    hostArch: "arm64",
    appArch: "arm64",
    runningUnderArm64Translation: false,
    availableVersion: null,
    downloadedVersion: null,
    downloadPercent: null,
    checkedAt: "2026-12-17T00:00:00.000Z",
    message: null,
    errorContext: null,
    canRetry: false,
    releaseNotes: [],
    omittedReleaseCount: 0,
  };

  it.each([
    { errorContext: "check", availableVersion: null, expected: "Could not check for updates" },
    { errorContext: "download", availableVersion: null, expected: "Update failed" },
    { errorContext: "download", availableVersion: "0.1.17", expected: "Update 0.1.17 available" },
  ] as const)("labels a failed $errorContext with $availableVersion", (row) => {
    expect(
      resolveLocalVersionStatusLabel({
        ...baseState,
        status: "error",
        errorContext: row.errorContext,
        availableVersion: row.availableVersion,
        canRetry: row.availableVersion !== null,
      }),
    ).toBe(row.expected);
  });
});

describe("sortDesktopClientSessions", () => {
  it("puts the current session first, then connected ones, then newest issued", () => {
    const session = (sessionId: string, issuedAt: string, current = false, connected = false) =>
      ({ sessionId, issuedAt, current, connected }) as unknown as ServerClientSessionRecord;
    const sorted = sortDesktopClientSessions([
      session("old", "2026-01-01T00:00:00.000Z"),
      session("connected", "2026-01-02T00:00:00.000Z", false, true),
      session("new", "2026-01-03T00:00:00.000Z"),
      session("current", "2025-12-01T00:00:00.000Z", true),
    ]);
    expect(sorted.map((entry) => entry.sessionId)).toEqual(["current", "connected", "new", "old"]);
  });
});

describe("summarizeAuthorizedClients", () => {
  it("shows loading, not zero clients, until the access snapshot arrives", () => {
    expect(summarizeAuthorizedClients(null, true)).toBe("Loading…");
    expect(summarizeAuthorizedClients(null, false)).toBeNull();
    expect(summarizeAuthorizedClients({ sessions: [], links: [] }, false)).toBe("0 clients");
  });
});
