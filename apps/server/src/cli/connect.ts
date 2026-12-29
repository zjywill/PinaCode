import { AuthRelayReadScope, AuthRelayWriteScope } from "@t3tools/contracts/auth";
import {
  type EnvironmentConnectReachability,
  EnvironmentHttpApi,
  formatConnectReachable,
} from "@t3tools/contracts/environmentHttp";
import {
  type RelayClientInstallProgressEvent,
  type RelayClientInstallProgressStage,
} from "@t3tools/contracts/relayClient";
import * as CliError from "effect/cli/CliError";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import { CLOUD_ENDPOINT_RUNTIME_CONFIG } from "../cloud/config.ts";

import { RelayOkResponse } from "@t3tools/contracts/relay";
import { isLocalLoopbackHost } from "@t3tools/shared/hostClassification";
import * as RelayClient from "@t3tools/shared/relayClient";
import { withRelayClientTracing } from "@t3tools/shared/relayTracing";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Console from "effect/Console";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as References from "effect/References";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as GlobalFlag from "effect/cli/GlobalFlag";
import * as Prompt from "effect/cli/Prompt";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ManagedLimits from "../policy/managedLimits.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as BootService from "../cloud/bootService.ts";
import * as CliState from "../cloud/CliState.ts";
import * as CliTokenManager from "../cloud/CliTokenManager.ts";
import { formatReachabilityFailure, PUBLICATION_WAIT } from "../cloud/ConnectReachability.ts";
import { filterRelayResponse } from "../cloud/relayResponse.ts";
import { CLOUD_LINK_REVOKED, CLOUD_LINKED_USER_ID, RELAY_URL_SECRET } from "../cloud/config.ts";
import { relayUrlConfig } from "../cloud/publicConfig.ts";
import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ExternalLauncher from "../process/externalLauncher.ts";
import {
  isProcessAlive,
  readLiveServerRuntimeState,
  readPersistedServerRuntimeState,
} from "../serverRuntimeState.ts";
import { projectLocationFlags, resolveCliAuthConfig } from "./config.ts";
import * as RunningServer from "./runningServer.ts";
import { resolveHostCliHint } from "./invocation.ts";
import * as CliService from "./service.ts";
import { printJson } from "./thread.ts";

const jsonFlag = Flag.Boolean("json").pipe(
  Flag.withDescription("Emit JSON instead of human-readable output."),
  Flag.withDefault(false),
);

function bytesToString(value: Uint8Array): string {
  return new TextDecoder().decode(value);
}

interface CloudCliStatus {
  readonly desired: boolean;
  readonly authenticated: boolean;
  readonly linked: boolean;
  readonly revoked: boolean;
  readonly cloudUserId: string | null;
  readonly relayUrl: string | null;
  readonly publishAgentActivity: boolean;
  readonly relayClient: RelayClient.RelayClientStatus;
  readonly linkMode: CliState.CliDesiredLinkMode;
  /** `null` when no server answered the live check, or none ran because no tunnel is wanted. */
  readonly reachability: EnvironmentConnectReachability | null;
}

function formatRelayClientStatus(executable: RelayClient.RelayClientStatus): ReadonlyArray<string> {
  switch (executable.status) {
    case "available": {
      const source =
        executable.source === "path"
          ? "PATH"
          : executable.source === "managed"
            ? "managed install"
            : "configured override";
      return [
        `  Relay client: available via ${source}`,
        `    Path: ${executable.executablePath}`,
        `    Version: ${executable.version}`,
      ];
    }
    case "missing":
      return ["  Relay client: not installed"];
    case "unsupported":
      return [
        `  Relay client: unsupported on ${executable.platform}-${executable.arch}`,
        `    Managed version: ${executable.version}`,
      ];
  }
}

function formatCloudStatus(
  status: CloudCliStatus,
  commands: { readonly link: string; readonly serviceStatus: string },
  options?: { readonly json?: boolean },
): string {
  if (options?.json) {
    return JSON.stringify(status, null, 2);
  }

  const provisioned = status.revoked
    ? "removed from T3 Connect"
    : status.linked
      ? "provisioned"
      : status.desired && status.authenticated
        ? "pending server startup"
        : "not provisioned";
  const publishOnly = status.desired && status.linkMode === "publish_only";
  const nextStep = !status.authenticated
    ? `Run \`${commands.link}\` to authorize and enable T3 Connect.`
    : status.revoked
      ? `Run \`${commands.link}\` to link this environment again.`
      : !status.desired
        ? `Run \`${commands.link}\` to enable T3 Connect.`
        : !status.linked
          ? publishOnly
            ? "Connect directly over LAN or Tailscale."
            : "Start T3 to provision the environment link and launch its managed tunnel."
          : undefined;

  return [
    "T3 Connect",
    `  Exposure: ${status.desired && !publishOnly ? "enabled" : "disabled"}`,
    `  Authorization: ${status.authenticated ? "stored credential" : "missing"}`,
    `  Environment link: ${provisioned}`,
    `  Relay: ${status.relayUrl ?? "not provisioned"}`,
    ...formatRelayClientStatus(status.relayClient),
    ...(!status.desired
      ? []
      : publishOnly
        ? [
            "",
            "Remote access through this legacy link is off, so other devices need their own route to this machine, such as LAN or Tailscale.",
          ]
        : status.reachability === null
          ? [
              "",
              `No running server answered, so reachability was not checked. Check the background service with \`${commands.serviceStatus}\`.`,
            ]
          : status.reachability.status === "reachable"
            ? [
                "",
                `✓ Other devices can reach this machine · ${formatConnectReachable(status.reachability)}`,
              ]
            : ["", formatReachabilityFailure(status.reachability)]),
    ...(nextStep ? ["", `Next: ${nextStep}`] : []),
  ].join("\n");
}

const CLOUD_CLI_LIVE_SERVER_TIMEOUT = Duration.seconds(5);

const confirmRelayClientInstall = (version: string) =>
  Prompt.run(
    Prompt.Confirm({
      message: `The T3 relay client is required for T3 Connect. Download and install version ${version}?`,
      initial: false,
    }),
  );

function relayClientInstallProgressMessage(stage: RelayClientInstallProgressStage): string {
  switch (stage) {
    case "checking":
      return "Checking existing installation";
    case "waiting_for_lock":
      return "Waiting for installation lock";
    case "downloading":
      return "Downloading";
    case "verifying":
      return "Verifying download";
    case "installing":
      return "Installing";
    case "validating":
      return "Validating executable";
    case "activating":
      return "Activating installation";
  }
}

const reportRelayClientInstallProgress = (event: RelayClientInstallProgressEvent) =>
  event.type === "progress"
    ? Console.log(`Relay client: ${relayClientInstallProgressMessage(event.stage)}...`)
    : Effect.void;

export const acquireRelayClientForLink = Effect.fn("cloud.cli.acquire_relay_client_for_link")(
  function* <ConfirmError, ConfirmContext>(
    relayClient: RelayClient.RelayClient["Service"],
    confirmInstall: (version: string) => Effect.Effect<boolean, ConfirmError, ConfirmContext>,
    reportProgress: (event: RelayClientInstallProgressEvent) => Effect.Effect<void>,
  ) {
    const executable = yield* relayClient.resolve;
    if (executable.status === "available") {
      return Option.some(executable);
    }
    if (executable.status === "unsupported") {
      return Option.some(yield* relayClient.installWithProgress(reportProgress));
    }
    if (!(yield* confirmInstall(executable.version))) {
      return Option.none();
    }
    return Option.some(yield* relayClient.installWithProgress(reportProgress));
  },
);

type LiveCloudActionResult =
  | { readonly status: "not-running" }
  | { readonly status: "server-gone" }
  | { readonly status: "succeeded" }
  | { readonly status: "failed"; readonly cause: Cause.Cause<unknown> };

const runLiveCloudUnlink = Effect.fn("cloud.cli.run_live_unlink")(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const runtimeState = yield* readPersistedServerRuntimeState(config.serverRuntimeStatePath);
  if (Option.isNone(runtimeState)) {
    return { status: "not-running" } satisfies LiveCloudActionResult;
  }
  // A killed server leaves its record behind, and another process may own its port by now.
  if (!isProcessAlive(runtimeState.value.pid)) {
    return { status: "server-gone" } satisfies LiveCloudActionResult;
  }

  const result = yield* Effect.exit(
    RunningServer.serverClient(runtimeState.value.origin, [AuthRelayWriteScope]).pipe(
      Effect.flatMap((client) => client.connect.unlink({ headers: {} })),
      Effect.timeout(CLOUD_CLI_LIVE_SERVER_TIMEOUT),
      Effect.scoped,
    ),
  );
  return Exit.isSuccess(result)
    ? ({ status: "succeeded" } satisfies LiveCloudActionResult)
    : ({ status: "failed", cause: result.cause } satisfies LiveCloudActionResult);
});

// One check probes the endpoint, the tunnel edge, and Tailscale, each with its own timeout.
// Room for the server's probes, which run one after another, after its wait for a new address.
const CLOUD_CLI_REACHABILITY_TIMEOUT = Duration.sum(Duration.seconds(30), PUBLICATION_WAIT);
const CLOUD_CLI_REACHABILITY_WAIT = Duration.seconds(60);
const CLOUD_CLI_REACHABILITY_RETRY = Duration.seconds(5);

/** Asks the running server to check T3 Connect now. `null` when no server answers. */
const checkLiveReachability = Effect.fn("cloud.cli.check_live_reachability")(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const runtimeState = yield* readLiveServerRuntimeState(config.serverRuntimeStatePath);
  if (Option.isNone(runtimeState)) return null;
  return yield* RunningServer.serverClient(runtimeState.value.origin, [AuthRelayReadScope]).pipe(
    Effect.flatMap((client) => client.connect.checkReachability({ headers: {} })),
    Effect.timeout(CLOUD_CLI_REACHABILITY_TIMEOUT),
    Effect.scoped,
    Effect.orElseSucceed(() => null),
  );
});

function formatAlertBox(text: string): string {
  const lines = text.split("\n");
  const width = Math.max(...lines.map((line) => line.length));
  const color = process.stdout.isTTY === true && !process.env.NO_COLOR;
  const red = (line: string) => (color ? `\x1b[1;31m${line}\x1b[0m` : line);
  return [
    `┌${"─".repeat(width + 2)}┐`,
    ...lines.map((line) => `│ ${line.padEnd(width)} │`),
    `└${"─".repeat(width + 2)}┘`,
  ]
    .map(red)
    .join("\n");
}

/**
 * Waits for the server that `t3 connect` just started to prove other devices
 * can reach it, so a broken tunnel fails setup instead of looking green.
 */
export const waitForReachability = Effect.fn("cloud.cli.wait_for_reachability")(function* () {
  yield* Console.log("Checking T3 Connect...");
  const deadline =
    (yield* Clock.currentTimeMillis) + Duration.toMillis(CLOUD_CLI_REACHABILITY_WAIT);
  let last: EnvironmentConnectReachability | null = null;
  while (true) {
    last = (yield* checkLiveReachability()) ?? last;
    if (last?.status === "reachable") {
      yield* Console.log("✓ T3 Connect is reachable.");
      return;
    }
    if ((yield* Clock.currentTimeMillis) >= deadline) break;
    yield* Effect.sleep(CLOUD_CLI_REACHABILITY_RETRY);
  }
  yield* Console.error(
    formatAlertBox(
      last === null
        ? "✕ Could not check T3 Connect\n  The T3 server on this machine did not answer.\n  Fix: run `t3 service status`, then `t3 connect status`."
        : formatReachabilityFailure(last),
    ),
  );
  yield* Effect.sync(() => {
    process.exitCode = 1;
  });
});

type RelayUnlinkResult =
  | { readonly status: "not-authenticated" }
  | { readonly status: "revoked" }
  | { readonly status: "not-linked" };

type CloudDisconnectOperation = "live-server-unlink" | "relay-environment-unlink";

const logCloudDisconnectFailure = (
  operation: CloudDisconnectOperation,
  clearAuthorization: boolean,
  cause: Cause.Cause<unknown>,
) =>
  Effect.logWarning("T3 Connect disconnect operation failed.").pipe(
    Effect.annotateLogs({
      operation,
      clearAuthorization,
      cause: Cause.pretty(cause),
    }),
  );

const unlinkRelayEnvironment = Effect.fn("cloud.cli.unlink_relay_environment")(function* () {
  const tokens = yield* CliTokenManager.CloudCliTokenManager;
  const token = yield* tokens.getExisting;
  if (Option.isNone(token)) {
    return { status: "not-authenticated" } satisfies RelayUnlinkResult;
  }

  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;
  const environmentId = yield* environment.getEnvironmentId;
  const relayUrl = yield* relayUrlConfig;
  const httpClient = yield* HttpClient.HttpClient;
  const response = yield* HttpClientRequest.delete(
    `${relayUrl}/v1/client/environment-links/${encodeURIComponent(environmentId)}`,
  ).pipe(
    HttpClientRequest.bearerToken(token.value.accessToken),
    httpClient.execute,
    Effect.flatMap(filterRelayResponse),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(RelayOkResponse)),
    withRelayClientTracing,
  );
  return response.ok
    ? ({ status: "revoked" } satisfies RelayUnlinkResult)
    : ({ status: "not-linked" } satisfies RelayUnlinkResult);
});

/**
 * Prints the local disconnect outcome, then whether the relay record was revoked.
 * A missing CLI login or a failed relay DELETE leaves that record registered, so
 * those outcomes warn to deregister it from the T3 Connect account page.
 */
const reportCloudDisconnectResults = Effect.fn("cloud.cli.report_disconnect_results")(
  function* (input: {
    readonly baseDir: Option.Option<string>;
    readonly clearAuthorization: boolean;
    readonly liveResult: LiveCloudActionResult;
    readonly relayResult: Exit.Exit<RelayUnlinkResult, unknown>;
  }) {
    if (input.liveResult.status === "failed") {
      yield* logCloudDisconnectFailure(
        "live-server-unlink",
        input.clearAuthorization,
        input.liveResult.cause,
      );
      yield* Console.warn(
        "T3 Connect is disabled, but the running server could not stop its tunnel.\nRestart that server to stop the connector.",
      );
    } else {
      yield* Console.log("T3 Connect is disabled locally.");
      // A killed server cannot stop the connector it started, and nothing adopts it on restart.
      if (input.liveResult.status === "server-gone") {
        yield* Console.warn(
          "The server that ran T3 Connect is gone, but its cloudflared process may still be running.\nStop that process if it is.",
        );
      }
    }

    if (Exit.isFailure(input.relayResult)) {
      yield* logCloudDisconnectFailure(
        "relay-environment-unlink",
        input.clearAuthorization,
        input.relayResult.cause,
      );
      yield* Console.warn(
        input.clearAuthorization
          ? "Could not revoke the relay-side environment record before signing out.\nThe stored CLI authorization was still removed locally."
          : `Could not revoke the relay-side environment record yet.\nRun \`${yield* resolveHostCliHint("connect unlink", input.baseDir)}\` again when the relay is reachable, or deregister it from the T3 Connect page of your T3 account.`,
      );
    } else if (input.relayResult.value.status === "not-authenticated") {
      yield* Console.warn(
        "The relay-side environment record was not revoked.\nRemove it using a client that manages the T3 Connect account.",
      );
    } else if (input.relayResult.value.status === "revoked") {
      yield* Console.log("Revoked the relay-side environment record.");
    }
  },
);

export const disconnectCloud = Effect.fn("cloud.cli.disconnect")(function* (options: {
  readonly baseDir: Option.Option<string>;
  readonly clearAuthorization: boolean;
}) {
  yield* CliState.setCliDesiredCloudLink(false);
  const liveResult = yield* runLiveCloudUnlink();
  const relayResult = yield* Effect.exit(unlinkRelayEnvironment());
  yield* CliState.clearPersistedCloudLink;

  if (options.clearAuthorization) {
    const tokens = yield* CliTokenManager.CloudCliTokenManager;
    yield* tokens.clear;
  }

  yield* reportCloudDisconnectResults({ ...options, liveResult, relayResult });

  if (options.clearAuthorization) {
    yield* Console.log(
      "Signed out of T3 Connect locally.\nThe background service is managed separately with `t3 service`.",
    );
  }
  return liveResult;
});

export const runCloudCommand = Effect.fn("cloud.cli.run_cloud_command")(function* <A, E>(
  flags: { readonly baseDir: Option.Option<string> },
  run: Effect.Effect<
    A,
    E,
    | ServerSecretStore.ServerSecretStore
    | CliTokenManager.CloudCliTokenManager
    | RelayClient.RelayClient
    | EnvironmentAuth.EnvironmentAuth
    | BootService.BootService
    | SecureRandom.SecureRandom
    | FileSystem.FileSystem
    | Path.Path
    | HttpClient.HttpClient
    | Prompt.Environment
    | ServerConfig.ServerConfig
    | ServerEnvironment.ServerEnvironmentIdentity
    | ManagedPolicy.ManagedPolicy
  >,
  options?: {
    readonly quietLogs?: boolean;
  },
) {
  const logLevel = yield* GlobalFlag.LogLevel;
  const config = yield* resolveCliAuthConfig(flags, logLevel, options);
  const minimumLogLevel = options?.quietLogs ? "Error" : config.logLevel;
  const layerRuntime = Layer.mergeAll(
    ServerSecretStore.layer,
    CliTokenManager.layer.pipe(
      Layer.provide(ServerSecretStore.layer),
      Layer.provide(ExternalLauncher.layer),
    ),
    RelayClient.layerCloudflared({ baseDir: config.baseDir }),
    EnvironmentAuth.layerRuntime,
    CliService.layer(config),
  ).pipe(
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(ServerConfig.layer(config)),
    Layer.provide(Layer.succeed(References.MinimumLogLevel, minimumLogLevel)),
  );
  return yield* run.pipe(Effect.provide(layerRuntime));
});

/** Status, unlink, and logout stay available so a machine can leave Connect the policy turned off. */
export const requireConnectAllowed = Effect.gen(function* () {
  const policy = yield* ManagedPolicy.ManagedPolicy;
  if (!ManagedLimits.allowsConnect(policy)) {
    return yield* ManagedLimits.refuseConnect(policy);
  }
});

const connectedAs = (identity: string | null): string => (identity ? ` as ${identity}` : "");

function formatRelayClientReady(version: string): string {
  return `✓ Relay client ready · cloudflared ${version}`;
}

const linkEnvironmentForConnect = Effect.fn("cloud.cli.link_environment")(function* (options: {
  /** For `t3 up`, where the user already chose T3 Connect: install it quietly, without asking. */
  readonly installRelayClient?: boolean;
}) {
  const credential = yield* (yield* CliTokenManager.CloudCliTokenManager).getExisting;
  if (Option.isNone(credential)) {
    yield* Console.log(
      "This machine has no existing T3 Connect credential. Use t3 pair to connect a device.",
    );
    return null;
  }
  const identity = credential.value.identity ?? null;
  const relayClient = yield* RelayClient.RelayClient;
  const installed = yield* acquireRelayClientForLink(
    relayClient,
    options.installRelayClient === true ? () => Effect.succeed(true) : confirmRelayClientInstall,
    options.installRelayClient === true
      ? (event) =>
          event.type === "progress" && event.stage === "downloading"
            ? Console.log("Installing the T3 Connect relay client...")
            : Effect.void
      : reportRelayClientInstallProgress,
  );
  if (Option.isNone(installed)) {
    yield* Console.log("T3 Connect setup cancelled. The relay client was not installed.");
    return null;
  }
  if (options.installRelayClient !== true) {
    yield* Console.log(formatRelayClientReady(installed.value.version));
  }

  yield* CliState.setCliDesiredCloudLink(true, "managed");
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  yield* secrets.set(CliState.CLOUD_CLI_LINK_REQUESTED_SECRET, new TextEncoder().encode("true"));
  if (yield* CliState.dropRevokedCloudLink) {
    yield* Console.log("Replacing the link T3 Connect revoked.");
  }
  return { identity } as const;
});
export { linkEnvironmentForConnect };

const connectLinkCommand = Command.make("link", {
  ...projectLocationFlags,
}).pipe(
  Command.withDescription("Authorize this environment for T3 Connect on next start."),
  Command.withHandler((flags) =>
    runCloudCommand(
      flags,
      Effect.gen(function* () {
        yield* requireConnectAllowed;
        yield* Console.log("T3 Connect\n");
        const linked = yield* linkEnvironmentForConnect({});
        if (linked) {
          const config = yield* ServerConfig.ServerConfig;
          const running = yield* readLiveServerRuntimeState(config.serverRuntimeStatePath);
          const next = Option.isSome(running)
            ? `A Pina Code server is already running. Restart it to make this machine reachable: run \`${yield* resolveHostCliHint("service restart", flags.baseDir)}\` for the background service, or stop the server and start it again.`
            : `Start the server with \`${yield* resolveHostCliHint("serve", flags.baseDir)}\` to make this machine reachable.`;
          yield* Console.log(`✓ Authorized${connectedAs(linked.identity)}\n\nNext\n  ${next}`);
        }
      }),
    ),
  ),
);

// A revoked link can still have a live connector.
const hasManagedLink = Effect.fn("cli.mcp.hasManagedLink")(function* () {
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  return (
    Option.isSome(yield* secrets.get(CLOUD_LINKED_USER_ID)) &&
    Option.isSome(yield* secrets.get(CLOUD_ENDPOINT_RUNTIME_CONFIG)) &&
    Option.isNone(yield* secrets.get(CLOUD_LINK_REVOKED))
  );
});

const mcpUrlCommand = Command.make("url", {
  ...projectLocationFlags,
  json: jsonFlag,
}).pipe(
  Command.withDescription("Print the MCP URL of the running server on this machine."),
  Command.withHandler(
    Effect.fn("cli.mcp.url")(function* (flags) {
      const config = yield* resolveCliAuthConfig(flags, yield* GlobalFlag.LogLevel, {
        quietLogs: true,
        prepareDirectories: false,
      });
      const running = yield* readLiveServerRuntimeState(config.serverRuntimeStatePath).pipe(
        Effect.provideService(References.MinimumLogLevel, "None"),
      );
      if (Option.isNone(running)) {
        return yield* new CliError.UserError({
          cause: "server-not-running",
          userMessage: `No running Pina Code server uses ${config.baseDir}. Start Pina Code, then retry.`,
        });
      }
      const { origin, connectTunnel } = running.value;
      const client = yield* HttpApiClient.group(EnvironmentHttpApi, {
        group: "metadata",
        httpClient: yield* HttpClient.HttpClient,
        baseUrl: origin,
      });
      yield* client.descriptor().pipe(
        Effect.timeout(CLOUD_CLI_LIVE_SERVER_TIMEOUT),
        Effect.scoped,
        Effect.mapError(
          (cause) =>
            new CliError.UserError({
              cause,
              userMessage: "Could not reach the running Pina Code server.",
            }),
        ),
      );
      const local = new URL(origin);
      const connect =
        connectTunnel !== undefined &&
        isProcessAlive(connectTunnel.pid) &&
        (yield* hasManagedLink().pipe(
          Effect.provide(ServerSecretStore.layer.pipe(Layer.provide(ServerConfig.layer(config)))),
        ));
      const loopback = isLocalLoopbackHost(local.hostname);
      if (!connect && local.protocol !== "https:" && !loopback) {
        return yield* new CliError.UserError({
          cause: "no-mcp-url",
          userMessage:
            "MCP sign-in requires HTTPS or localhost. Turn on PinaCode Connect and retry.",
        });
      }
      if (!connect && loopback) {
        yield* Console.error(
          "Only agents on this machine can reach this URL. Turn on PinaCode Connect for hosted agents.",
        );
      } else if (connect && connectTunnel.unreachable) {
        yield* Console.error(
          "PinaCode Connect is unreachable. This URL will work when it recovers.",
        );
      }
      const url = connect ? `https://${connectTunnel.hostname}/mcp` : `${local.origin}/mcp`;
      yield* flags.json ? printJson({ url, connect }) : Console.log(url);
    }),
  ),
);

export const mcpCommand = Command.make("mcp").pipe(
  Command.withDescription("Connect outside agents to this environment over MCP."),
  Command.withSubcommands([mcpUrlCommand]),
);

const connectStatusCommand = Command.make("status", {
  ...projectLocationFlags,
  json: jsonFlag,
}).pipe(
  Command.withDescription(
    "Show T3 Connect setup and check that other devices can reach this machine.",
  ),
  Command.withHandler((flags) =>
    runCloudCommand(
      flags,
      Effect.gen(function* () {
        const secrets = yield* ServerSecretStore.ServerSecretStore;
        const relayClient = yield* RelayClient.RelayClient;
        const tokens = yield* CliTokenManager.CloudCliTokenManager;
        const [desired, authenticated, cloudUserId, relayUrl, revoked, executable, linkMode] =
          yield* Effect.all(
            [
              CliState.readCliDesiredCloudLink,
              tokens.hasCredential,
              secrets.get(CLOUD_LINKED_USER_ID),
              secrets.get(RELAY_URL_SECRET),
              secrets.get(CLOUD_LINK_REVOKED),
              relayClient.resolve,
              CliState.readCliDesiredLinkMode,
            ],
            { concurrency: "unbounded" },
          );
        // A publish-only link has no tunnel for other devices to reach.
        const reachability =
          desired && linkMode === "managed" ? yield* checkLiveReachability() : null;
        const status: CloudCliStatus = {
          desired,
          authenticated,
          linked: Option.isSome(cloudUserId),
          revoked: Option.isSome(cloudUserId) && Option.isSome(revoked),
          cloudUserId: Option.isSome(cloudUserId) ? bytesToString(cloudUserId.value) : null,
          relayUrl: Option.isSome(relayUrl) ? bytesToString(relayUrl.value) : null,
          publishAgentActivity: false,
          relayClient: executable,
          linkMode,
          reachability,
        };
        const commands = {
          link: yield* resolveHostCliHint("connect link", flags.baseDir),
          serviceStatus: yield* resolveHostCliHint("service status", flags.baseDir),
        };
        yield* Console.log(formatCloudStatus(status, commands, { json: flags.json }));
      }),
      {
        quietLogs: flags.json,
      },
    ),
  ),
);

const connectUnlinkCommand = Command.make("unlink", {
  ...projectLocationFlags,
}).pipe(
  Command.withDescription("Disable T3 Connect while retaining the stored authorization."),
  Command.withHandler((flags) =>
    runCloudCommand(flags, disconnectCloud({ baseDir: flags.baseDir, clearAuthorization: false })),
  ),
);

const connectLogoutCommand = Command.make("logout", {
  ...projectLocationFlags,
}).pipe(
  Command.withDescription("Disable T3 Connect and clear the stored CLI authorization."),
  Command.withHandler((flags) =>
    runCloudCommand(flags, disconnectCloud({ baseDir: flags.baseDir, clearAuthorization: true })),
  ),
);

// `t3 connect` itself is `t3 up --connect`, in up.ts.
export const connectSubcommands = [
  connectLinkCommand,
  connectStatusCommand,
  connectUnlinkCommand,
  connectLogoutCommand,
] as const;
