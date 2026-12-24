import { isNamedPinaConversation, isPinaThread } from "@t3tools/contracts/pina";
import { type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";

import { useGT } from "gt-react";
import { ArchiveIcon, CheckIcon, ChevronDownIcon, MessageCircleIcon } from "lucide-react";
import {
  refreshArchivedThreadsForEnvironment,
  useArchivedThreadSnapshots,
} from "../lib/archivedThreadsState";
import { Button } from "./ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "./ui/menu";

export function PinaConversationsMenu(props: {
  readonly environmentId: EnvironmentId;
  readonly conversations: readonly { readonly id: ThreadId; readonly title: string }[];
  readonly selectedId: ThreadId | null;
  readonly onOpen: (id: ThreadId) => void;
  readonly onRestore: (id: ThreadId) => void;
}) {
  const gt = useGT();
  const { snapshots, isLoading } = useArchivedThreadSnapshots([props.environmentId]);
  const archived = snapshots.flatMap(({ snapshot }) =>
    snapshot.threads.filter((thread) => isPinaThread(thread.id)),
  );
  const label = gt`Pina conversations`;
  const [firstConversation] = props.conversations;
  const hasOtherConversation =
    props.conversations.length > 1 ||
    (firstConversation !== undefined &&
      (props.selectedId === null
        ? isNamedPinaConversation(firstConversation.id)
        : firstConversation.id !== props.selectedId));
  if (!hasOtherConversation && archived.length === 0) return null;

  return (
    <Menu
      onOpenChange={(open) => {
        if (open) {
          refreshArchivedThreadsForEnvironment(props.environmentId);
        }
      }}
    >
      <MenuTrigger render={<Button variant="ghost-muted" size="icon-sm" aria-label={label} />}>
        <ChevronDownIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end" className="max-w-72">
        {props.conversations.map((conversation) => (
          <MenuItem key={conversation.id} onClick={() => props.onOpen(conversation.id)}>
            {conversation.id === props.selectedId ? (
              <CheckIcon aria-hidden />
            ) : (
              <MessageCircleIcon aria-hidden />
            )}
            <span className="min-w-0 truncate">{conversation.title}</span>
          </MenuItem>
        ))}
        {props.conversations.length > 0 && archived.length > 0 && <MenuSeparator />}
        {archived.map((conversation) => (
          <MenuItem
            key={conversation.id}
            onClick={() => props.onRestore(conversation.id)}
            aria-label={gt`Restore and open ${{ title: conversation.title }}`}
          >
            <ArchiveIcon aria-hidden />
            <span className="min-w-0 truncate">{conversation.title}</span>
          </MenuItem>
        ))}
        {isLoading && <MenuItem disabled>{gt`Loading archived conversations…`}</MenuItem>}
      </MenuPopup>
    </Menu>
  );
}
