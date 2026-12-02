import type { AppSymbolName } from "../../components/ui/AppSymbol";
import { msg, type Msg } from "gt-react-native";
import type { ThreadListV2Status } from "./threadListV2";

export interface StatusLabel {
  // Null when the icon and timer carry the status on their own.
  readonly label: string | Msg | null;
  readonly icon: AppSymbolName;
  readonly className: string;
  readonly iconTintClassName: string;
}
export const STATUS_LABEL_BY_STATUS: Partial<Record<ThreadListV2Status, StatusLabel>> = {
  approval: {
    label: msg({ context: "thread status, waiting for approval" })`Approval`,
    icon: "exclamationmark.shield",
    className: "text-warning-foreground",
    iconTintClassName: "accent-warning-foreground",
  },
  input: {
    label: msg({ context: "thread status, waiting for user input" })`Input`,
    icon: "questionmark.bubble",
    className: "text-adaptive-indigo-600-300",
    iconTintClassName: "accent-adaptive-indigo-600-300",
  },
  request: {
    label: msg({ context: "thread status, a guest request is waiting" })`Request`,
    icon: "person.crop.circle",
    className: "text-adaptive-fuchsia-600-300",
    iconTintClassName: "accent-adaptive-fuchsia-600-300",
  },
  working: {
    label: null,
    icon: "circle.dashed",
    className: "text-adaptive-sky-600-400",
    iconTintClassName: "accent-adaptive-sky-600-400",
  },
  waiting: {
    label: null,
    icon: "circle.dashed.inset.filled",
    className: "text-foreground-muted",
    iconTintClassName: "accent-foreground-muted",
  },
  failed: {
    label: msg({ context: "thread status" })`Failed`,
    icon: "exclamationmark.circle",
    className: "text-danger-foreground",
    iconTintClassName: "accent-danger-foreground",
  },
  limited: {
    label: msg({ context: "thread status, usage limit reached" })`Limited`,
    icon: "exclamationmark.circle",
    className: "text-warning-foreground",
    iconTintClassName: "accent-warning-foreground",
  },
};
export const DONE_STATUS_LABEL: StatusLabel = {
  label: msg({ context: "thread status, turn finished" })`Done`,
  icon: "checkmark.circle",
  className: "text-adaptive-emerald-700-300",
  iconTintClassName: "accent-adaptive-emerald-700-300",
};
