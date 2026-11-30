import { isPinaThread, type EnvironmentId, type ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArchiveIcon, CheckIcon, ChevronDownIcon, MessageCircleIcon } from "lucide-react";
import { useState } from "react";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [archiveEnvironment, setArchiveEnvironment] = useState<EnvironmentId | null>(null);
  const { snapshots, isLoading } = useArchivedThreadSnapshots(
    archiveEnvironment === props.environmentId ? [props.environmentId] : [],
  );
  const archived = snapshots.flatMap(({ snapshot }) =>
    snapshot.threads.filter((thread) => isPinaThread(thread.id)),
  );
  const label = gt("Pina conversations");

  return (
    <Menu
      open={menuOpen}
      onOpenChange={(open) => {
        setMenuOpen(open);
        if (open) {
          setArchiveEnvironment(props.environmentId);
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
        {archived.length > 0 && <MenuSeparator />}
        {archived.map((conversation) => (
          <MenuItem
            key={conversation.id}
            onClick={() => props.onRestore(conversation.id)}
            aria-label={gt("Restore and open {title}", { title: conversation.title })}
          >
            <ArchiveIcon aria-hidden />
            <span className="min-w-0 truncate">{conversation.title}</span>
          </MenuItem>
        ))}
        {isLoading && <MenuItem disabled>{gt("Loading archived conversations…")}</MenuItem>}
      </MenuPopup>
    </Menu>
  );
}
