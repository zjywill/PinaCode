import { environmentMcpUrl } from "@t3tools/client-runtime/connection";
import {
  mcpAccessDenials,
  mcpApiKeyHint,
  mcpApiKeyLabel,
  mcpAuthorizationValue,
} from "@t3tools/client-runtime/environment-access";
import type { AuthMcpApiKeyResult, AuthMcpClientAccess } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Option from "effect/Option";
import { useGT, useMessages } from "gt-react-native";
import { useRef, useState } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../../components/ui/AppText";
import { ListActionRow } from "../../../components/ui/ListActionRow";
import { ListChoiceRow } from "../../../components/ui/ListChoiceRow";
import { ListRow } from "../../../components/ui/ListRow";
import { Sheet } from "../../../components/ui/Sheet";
import { copyTextWithHaptic, tryCopyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { authEnvironment } from "../../../state/auth";
import { usePreparedConnection } from "../../../state/session";
import { useAtomCommand } from "../../../state/use-atom-command";
import { LINK_ACCESS_CHOICES } from "../../threads/LinkRequestCard";
import { SettingsSection } from "../components/SettingsSection";
import type { useEnvironmentAccess } from "./useEnvironmentAccess";

interface Props {
  readonly environmentId: EnvironmentId;
  readonly access: ReturnType<typeof useEnvironmentAccess>;
}

export function McpApiKeySection(props: Props) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection>
      <ListRow
        icon="key"
        label={gt`MCP API Key`}
        description={
          props.access.pairingDenial ??
          gt`Choose an access level for an app that uses an Authorization header. Revoke its key under Authorized clients.`
        }
        disabled={props.access.pairingDenial !== undefined}
        onPress={() => setOpen(true)}
      />
      {open ? <McpApiKeySheet {...props} onClose={() => setOpen(false)} /> : null}
    </SettingsSection>
  );
}

function McpApiKeySheet({
  environmentId,
  access,
  onClose,
}: Props & { readonly onClose: () => void }) {
  const gt = useGT();
  const messages = useMessages();
  const insets = useSafeAreaInsets();
  const prepared = usePreparedConnection(environmentId);
  const url = access.presentation
    ? environmentMcpUrl({
        entry: access.presentation.entry,
        connectedTarget: Option.getOrUndefined(prepared)?.target,
      })
    : null;
  const denied = mcpAccessDenials(
    access.session,
    access.presentation?.serverConfig?.managedPolicy,
    messages,
  );
  const [level, setLevel] = useState<AuthMcpClientAccess>("read-only");
  const [apiKey, setApiKey] = useState<AuthMcpApiKeyResult | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlight = useRef(false);
  const createKey = useAtomCommand(authEnvironment.createMcpApiKey, {
    reportFailure: false,
    reportDefect: false,
  });
  const generate = async () => {
    const selected = LINK_ACCESS_CHOICES.find((choice) => choice.access === level);
    if (!selected || denied.has(level) || inFlight.current || apiKey) return;
    inFlight.current = true;
    setPending(true);
    setNotice(null);
    const result = await createKey({
      environmentId,
      input: { access: level, label: mcpApiKeyLabel(messages(selected.label), messages) },
    });
    inFlight.current = false;
    setPending(false);
    if (result._tag === "Success") setApiKey(result.value);
    else setNotice(gt`Could not generate the API key. Try again.`);
  };
  const copy = async () => {
    if (!apiKey) return;
    const copied = await tryCopyTextWithHaptic(mcpAuthorizationValue(apiKey), {
      target: "Authorization",
    });
    setNotice(copied ? gt`Copied` : gt`Could not copy Authorization. Try again.`);
  };
  return (
    <Sheet title={gt`MCP API Key`} onClose={onClose} dismissDisabled={pending}>
      <ScrollView
        nestedScrollEnabled
        className="flex-1 bg-sheet-solid"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="gap-5 p-5"
        contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
      >
        <SettingsSection title={gt`Access`}>
          {LINK_ACCESS_CHOICES.map((choice, index) => (
            <ListChoiceRow
              key={choice.access}
              label={messages(choice.label)}
              description={denied.get(choice.access) ?? messages(choice.description)}
              selected={choice.access === level}
              disabled={pending || apiKey !== null || denied.has(choice.access)}
              separated={index > 0}
              onPress={() => setLevel(choice.access)}
            />
          ))}
        </SettingsSection>
        <SettingsSection separated footer={mcpApiKeyHint(apiKey, messages)}>
          {url ? (
            <ListActionRow
              icon="doc.on.doc"
              label={gt`MCP URL`}
              description={url}
              onPress={() => copyTextWithHaptic(url, { target: "MCP URL" })}
            />
          ) : null}
          <ListActionRow
            icon={apiKey ? "checkmark" : "key"}
            label={apiKey ? gt`Generated` : gt`Generate API Key`}
            loading={pending}
            disabled={apiKey !== null || denied.has(level)}
            onPress={() => void generate()}
          />
          <ListActionRow
            icon="doc.on.doc"
            label={gt`Copy Authorization`}
            disabled={!apiKey}
            onPress={() => void copy()}
          />
        </SettingsSection>
        {notice ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-foreground">
            {notice}
          </Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}
