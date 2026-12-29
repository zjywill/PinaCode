import { AuthMcpClientAccess, type AuthMcpApiKeyResult } from "@t3tools/contracts/auth";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  mcpAccessDenials,
  mcpApiKeyHint,
  mcpApiKeyLabel,
  mcpAuthorizationValue,
} from "@t3tools/client-runtime/environment-access";
import { environmentMcpUrl } from "@t3tools/client-runtime/connection";
import { offersLinkedEnvironments } from "@t3tools/client-runtime/link-request";

import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, CopyIcon } from "lucide-react";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { type M, msg, T, useGT, useMessages, Var } from "gt-react";
import { type ReactNode, useState } from "react";

import { isElectron } from "~/env";
import {
  namedClipboardTarget,
  useCopyToClipboard,
  writeTextToClipboard,
} from "~/hooks/useCopyToClipboard";
import { useNowSecond } from "~/hooks/useNowSecond";
import { readLocalApi } from "~/localApi";
import { type EnvironmentPresentation, useEnvironmentIdentities } from "~/state/environments";
import { useManagedPolicy } from "~/state/managedPolicy";
import { mintMcpApprovalCodeOn } from "~/state/peerPairingCode";
import { peerLinkEnvironment } from "~/state/peerLinks";
import { useEnvironmentQuery } from "~/state/query";
import { authEnvironment } from "~/state/auth";
import { useEnvironmentSessionState, usePreparedConnection } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { CommandBlock } from "../CommandBlock";
import { AccessOption, accessConfig } from "../auth/ConnectAgentSurface";
import { useAccessEnvironment } from "../settings/useAccessEnvironment";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { RadioGroup } from "../ui/radio-group";
import { toastManager } from "../ui/toast";
import { WizardFooter, WizardHeader, WizardPanel, WizardPopup, WizardSteps } from "../ui/wizard";
import { MCP_APPS, type McpApp, mcpHandoffAction, OTHER_MCP_APP_STEPS } from "./mcpApps";
import { closeUseInAnotherApp } from "./useInAnotherAppDialogStore";

export function UseInAnotherAppDialog({
  requested,
  apiKeyOnly = false,
}: {
  readonly requested: EnvironmentId | null;
  readonly apiKeyOnly?: boolean;
}) {
  const gt = useGT();
  const { environment, label } = useAccessEnvironment(requested);
  const title = apiKeyOnly
    ? gt`MCP API Key · ${{ environment: label ?? "Pina Code" }}`
    : gt`Use Pina Code in another app (MCP) · ${{ environment: label ?? "Pina Code" }}`;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : closeUseInAnotherApp())}>
      <WizardPopup>
        {environment !== null ? (
          <Wizard
            key={environment.environmentId}
            environment={environment}
            title={title}
            apiKeyOnly={apiKeyOnly}
          />
        ) : (
          <>
            <WizardHeader title={title} />
            <WizardPanel>
              <GateMessage title={gt`Connect to an environment first.`} />
            </WizardPanel>
          </>
        )}
      </WizardPopup>
    </Dialog>
  );
}

const STEPS = [
  msg({ context: "wizard step: choose the app" })`App`,
  msg({ context: "wizard step: choose permissions" })`Access`,
  msg({ context: "wizard step: connect the app" })`Connect`,
];
type Step = 0 | 1 | 2;
type Choice = McpApp | "other";

function Wizard({
  apiKeyOnly,
  environment,
  title,
}: {
  readonly environment: EnvironmentPresentation;
  readonly title: string;
  readonly apiKeyOnly: boolean;
}) {
  const gt = useGT();
  const messages = useMessages();
  const prepared = usePreparedConnection(environment.environmentId);
  const mcpUrl = environmentMcpUrl({
    entry: environment.entry,
    connectedTarget: Option.getOrUndefined(prepared)?.target,
  });
  const session = useEnvironmentSessionState(environment.environmentId);
  const policy = useManagedPolicy(environment.environmentId);
  const levels = mcpAccessDenials(session.hasError ? null : session.data, policy, messages);
  const firstStep = apiKeyOnly ? 1 : 0;
  const [step, setStep] = useState<Step>(firstStep);
  const [choice, setChoice] = useState<Choice | null>(apiKeyOnly ? "other" : null);
  const [picked, setPicked] = useState<AuthMcpClientAccess | null>(apiKeyOnly ? "read-only" : null);
  const access = picked ?? DEFAULT_LEVELS.find((level) => !levels.has(level)) ?? null;
  const canGrant = access !== null && !levels.has(access);
  const open = mcpUrl !== null && environment.connection.phase === "connected";
  const next = () => {
    if (step === 1) setPicked(access);
    setStep(step === 0 ? 1 : 2);
  };
  const appName = choice === null || choice === "other" ? gt`the app` : choice.name;
  return (
    <>
      <WizardHeader title={title}>
        {open ? (
          <WizardSteps
            steps={STEPS.slice(firstStep).map((step) => messages(step))}
            currentStep={step - firstStep}
            isStepDisabled={(index) => index + firstStep > step}
            onStepChange={(index) => setStep((index + firstStep) as Step)}
          />
        ) : null}
      </WizardHeader>
      <WizardPanel>
        {!open ? (
          <GateMessage title={gt`Connect to a reachable environment first.`} />
        ) : step === 0 ? (
          <AppStep choice={choice} onChoose={setChoice} />
        ) : step === 1 ? (
          <section className="space-y-3">
            <h3 className="text-sm font-medium"> {gt`What can ${{ app: appName }} do?`}</h3>
            <RadioGroup
              aria-label={gt`What can ${{ app: appName }} do?`}
              value={access}
              onValueChange={(value) => setPicked(value as AuthMcpClientAccess)}
            >
              {AuthMcpClientAccess.literals.map((level) => (
                <AccessOption
                  key={level}
                  access={level}
                  selected={level === access}
                  disabledReason={levels.get(level)}
                  description={
                    level === "full-access"
                      ? gt`Runs commands and edits files without asking`
                      : null
                  }
                />
              ))}
            </RadioGroup>
          </section>
        ) : choice !== null && access !== null ? (
          canGrant ? (
            <ConnectStep
              key={access}
              environment={environment}
              mcpUrl={mcpUrl}
              choice={choice}
              access={access}
              apiKeyOnly={apiKeyOnly}
            />
          ) : (
            <GateMessage
              title={levels.get(access) ?? gt`This device cannot grant this access level.`}
            />
          )
        ) : null}
      </WizardPanel>
      {open ? (
        <WizardFooter
          leading={step === 2 ? <ManageAccessButton environment={environment} /> : undefined}
        >
          {step === 1 && !apiKeyOnly ? (
            <Button variant="outline" onClick={() => setStep(0)}>
              <T>Back</T>
            </Button>
          ) : null}
          {step === 2 ? (
            <Button onClick={closeUseInAnotherApp}>
              <T>Done</T>
            </Button>
          ) : (
            <Button disabled={step === 0 ? choice === null : !canGrant} onClick={next}>
              <T>Next</T>
            </Button>
          )}
        </WizardFooter>
      ) : null}
    </>
  );
}

/** The level the Access step starts at: Auto, else the next one down that can be granted. */
const DEFAULT_LEVELS: readonly AuthMcpClientAccess[] = [
  "auto",
  "auto-accept-edits",
  "approval-required",
  "read-only",
];

function GateMessage({
  title,
  lines = [],
  children,
}: {
  readonly title: string;
  readonly lines?: readonly string[];
  readonly children?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-base font-medium">{title}</h3>
      {lines.length > 0 ? (
        <div className="space-y-1 text-sm text-muted-foreground">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {children}
    </section>
  );
}

function AppStep({
  choice,
  onChoose,
}: {
  readonly choice: Choice | null;
  readonly onChoose: (choice: Choice) => void;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">
        <T>Which app?</T>
      </h3>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {MCP_APPS.filter((app) => !app.hidden).map((app) => (
          <button
            key={app.id}
            type="button"
            aria-pressed={choice === app}
            onClick={() => onChoose(app)}
            className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-transparent px-1 py-3 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/8"
          >
            <img
              src={app.logo}
              alt=""
              className="size-10 rounded-lg ring-1 ring-black/10 dark:ring-white/12"
            />
            <span className="max-w-full truncate whitespace-nowrap text-xs font-medium">
              {app.name}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-pressed={choice === "other"}
        onClick={() => onChoose("other")}
        className="w-full rounded-lg border border-border px-3 py-2.5 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/8"
      >
        <T>Something else…</T>
      </button>
    </section>
  );
}

function ConnectStep({
  apiKeyOnly,
  environment,
  mcpUrl,
  choice,
  access,
}: {
  readonly environment: EnvironmentPresentation;
  readonly mcpUrl: string;
  readonly apiKeyOnly: boolean;
  readonly choice: Choice;
  readonly access: AuthMcpClientAccess;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [anotherWay, setAnotherWay] = useState(choice === "other");
  const app = choice === "other" ? null : choice;
  const message = app?.handoff.kind === "copy-message" ? app.handoff.message(mcpUrl) : null;
  const supportsKeys = environment.serverConfig?.environment.capabilities.mcpApiKeys === true;
  return (
    <section className="space-y-4">
      {!anotherWay && app ? <PrimaryAction app={app} mcpUrl={mcpUrl} /> : null}
      <CopyRow label="URL" value={mcpUrl} />
      {anotherWay && !apiKeyOnly ? (
        <>
          {message ? <CopyRow label={gt`Message`} value={message} /> : null}
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            {(app?.steps ?? OTHER_MCP_APP_STEPS).map((step) => (
              <li key={step}>{messages(step)}</li>
            ))}
          </ol>
          {app === null ? (
            <p className="text-xs text-muted-foreground">
              <T>Apps that require their own client ID cannot connect.</T>
            </p>
          ) : app.docs ? (
            <TextButton onClick={() => openLink(app.docs ?? "", messages)}>
              {gt`${{ app: app.name }} help`}
            </TextButton>
          ) : null}
        </>
      ) : null}
      {!apiKeyOnly ? (
        <ApprovalCode
          environmentId={environment.environmentId}
          name={environment.label}
          access={access}
        />
      ) : null}
      {supportsKeys ? (
        <McpApiKey environmentId={environment.environmentId} appName={app?.name} access={access} />
      ) : null}
      {app === null ? null : anotherWay ? (
        <TextButton onClick={() => setAnotherWay(false)}>
          {app.handoff.kind === "commands" ? gt`Back to commands` : gt`Back to one click`}
        </TextButton>
      ) : (
        <TextButton onClick={() => setAnotherWay(true)}>
          <T>Set up another way</T>
        </TextButton>
      )}
      <LinkedLine environment={environment} access={access} />
    </section>
  );
}

function McpApiKey({
  environmentId,
  appName,
  access,
}: {
  readonly environmentId: EnvironmentId;
  readonly appName: string | undefined;
  readonly access: AuthMcpClientAccess;
}) {
  const gt = useGT();
  const messages = useMessages();
  const createKey = useAtomCommand(authEnvironment.createMcpApiKey, {
    reportFailure: false,
    reportDefect: false,
  });
  const [apiKey, setApiKey] = useState<AuthMcpApiKeyResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: namedClipboardTarget("Authorization"),
    onCopy: () => setError(null),
    onError: () => setError(gt`Could not copy Authorization. Try again.`),
  });
  const level = messages(accessConfig[access].label);
  const generate = async () => {
    setPending(true);
    setError(null);
    const result = await createKey({
      environmentId,
      input: { access, label: mcpApiKeyLabel(level, messages, appName) },
    });
    setPending(false);
    if (result._tag === "Success") setApiKey(result.value);
    else setError(gt`Could not generate the API key. Try again.`);
  };
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{gt`API Key · ${{ level }}`}</span>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending || apiKey !== null}
            onClick={() => void generate()}
          >
            {apiKey ? <CheckIcon /> : null}
            {apiKey ? gt`Generated` : pending ? gt`Generating…` : gt`Generate API Key`}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!apiKey}
            onClick={() => apiKey && copyToClipboard(mcpAuthorizationValue(apiKey), undefined)}
          >
            {isCopied ? <CheckIcon /> : <CopyIcon />}
            {isCopied ? gt`Copied` : gt`Copy Authorization`}
          </Button>
        </div>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {mcpApiKeyHint(apiKey, messages)}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function TextButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
    >
      {children}
    </button>
  );
}

function openLink(url: string, m: M) {
  void readLocalApi()
    ?.shell.openExternal(url)
    .catch((error: unknown) =>
      toastManager.add({
        type: "error",
        title: m(msg("Could not open the link")),
        description: error instanceof Error ? error.message : url,
      }),
    );
}

function PrimaryAction({ app, mcpUrl }: { readonly app: McpApp; readonly mcpUrl: string }) {
  const gt = useGT();
  const messages = useMessages();
  const action = mcpHandoffAction(app, mcpUrl, messages);
  const note = app.note ? (
    <p className="text-xs text-muted-foreground"> {messages(app.note)}</p>
  ) : null;
  if (action === null) {
    return (
      <div className="space-y-2">
        {app.handoff.kind === "commands"
          ? app.handoff
              .commands(mcpUrl)
              .map((command) => <CommandBlock key={command} command={command} />)
          : null}
        <p className="text-xs text-muted-foreground">
          {" "}
          {gt`Run these where ${{ app: app.name }} runs.`}
        </p>
        {note}
      </div>
    );
  }
  const { copy, link, appLink } = action;
  // The desktop app reports a link nothing opens and falls back; a browser cannot tell, and
  // opens an app link in place (a new tab for it would stay blank), so its toast keeps the web.
  const openApp = () => {
    if (appLink === null) return openLink(link, messages);
    if (!isElectron) return window.location.assign(appLink);
    void readLocalApi()
      ?.shell.openExternal(appLink)
      .catch(() => openLink(link, messages));
  };
  const handOff = async () => {
    if (copy !== null) {
      // The app opens only once the copy lands, so it never gets an older clipboard.
      const copied = await writeTextToClipboard(copy.text, namedClipboardTarget(copy.title)).catch(
        () => false,
      );
      if (!copied) {
        toastManager.add({
          type: "error",
          title: gt`Could not copy`,
          description: gt`Use Set up another way.`,
        });
        return;
      }
      toastManager.add({
        type: "success",
        title: copy.title,
        // A browser can block an open that follows the copy, and no platform reliably reports an
        // app link nothing handles (Linux says it opened), so these keep a way through.
        ...(isElectron && appLink === null
          ? {}
          : {
              actionProps: {
                children:
                  appLink === null ? gt`Open ${{ app: app.name }}` : gt`Get ${{ app: app.name }}`,
                onClick: () => openLink(link, messages),
              },
            }),
      });
    }
    openApp();
  };
  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={() => void handOff()}>
        {action.label}
      </Button>
      {note}
    </div>
  );
}

/** "Get code" mints on click; the code is never copied or sent anywhere by itself. */
function ApprovalCode({
  environmentId,
  name,
  access,
}: {
  readonly environmentId: EnvironmentId;
  readonly name: string;
  readonly access: AuthMcpClientAccess;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [code, setCode] = useState<{
    readonly credential: string;
    readonly expiresAt: number;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = useNowSecond();
  const live = code !== null && now < code.expiresAt;
  const mint = async () => {
    setPending(true);
    setError(null);
    const result = await mintMcpApprovalCodeOn(environmentId, access);
    setPending(false);
    if (Result.isSuccess(result)) {
      setCode({
        credential: result.success.credential,
        expiresAt: result.success.expiresAt.epochMilliseconds,
      });
    } else {
      setError(gt`Could not get a code from ${{ environment: name }}. Try again.`);
    }
  };
  const left = code === null ? 0 : Math.max(0, Math.floor((code.expiresAt - now) / 1000));
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          <T>
            Code to approve{" "}
            <span className="font-medium">
              <Var>{messages(accessConfig[access].label)}</Var>
            </span>
          </T>
        </span>
        {live ? null : (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => void mint()}>
            {pending ? gt`Getting code…` : code === null ? gt`Get code` : gt`New code`}
          </Button>
        )}
      </div>
      {code !== null ? (
        live ? (
          <>
            <CopyRow label={gt`Code`} value={code.credential} />
            <p className="text-xs text-muted-foreground">
              {gt`Expires ${{ time: [Math.floor(left / 60), String(left % 60).padStart(2, "0")].join(":") }} · one use`}
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            <T>The code expired.</T>
          </p>
        )
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function CopyRow({ label, value }: { readonly label: string; readonly value: string }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    timeout: 1500,
    target: namedClipboardTarget(label),
  });
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-sm">{value}</span>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={gt`Copy ${{ label }}`}
        onClick={() => copyToClipboard(value, undefined)}
      >
        {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      </Button>
    </div>
  );
}

const levelRank = (level: AuthMcpClientAccess) => AuthMcpClientAccess.literals.indexOf(level);

/** Machines this environment links to, at the level a call forwarded there gets. */
function LinkedLine({
  environment,
  access,
}: {
  readonly environment: EnvironmentPresentation;
  readonly access: AuthMcpClientAccess;
}) {
  const gt = useGT();
  const messages = useMessages();
  const offered = offersLinkedEnvironments(environment.serverConfig);
  const links = useEnvironmentQuery(
    offered
      ? peerLinkEnvironment.list({ environmentId: environment.environmentId, input: {} })
      : null,
  ).data?.links;
  const identities = useEnvironmentIdentities();
  if (!offered || links === undefined || links.length === 0) return null;
  const named = links.map((link) => {
    const name =
      identities.find((identity) => identity.environmentId === link.environmentId)?.label ??
      link.label;
    // A forwarded call keeps the lower of the app's level and the link's own.
    const level = levelRank(link.access) < levelRank(access) ? link.access : access;
    return `${name} · ${link.status === "expired" ? gt`Expired` : messages(accessConfig[level].label)}`;
  });
  return (
    <p className="text-xs text-muted-foreground">
      {" "}
      {gt`Linked: ${{ environments: named.join(", ") }}`}
    </p>
  );
}

/** Opens Sharing & access on this environment, where its clients and T3 Connect tunnels live. */
function ManageAccessButton({
  environment,
  label,
}: {
  readonly environment: EnvironmentPresentation;
  readonly label?: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      onClick={() => {
        closeUseInAnotherApp();
        void navigate({ to: "/settings/access", search: { machine: environment.environmentId } });
      }}
    >
      {label ?? gt`Manage access`}
    </Button>
  );
}
