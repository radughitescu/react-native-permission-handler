import type { CheckedStatus, PermissionStatus } from "../types";
import type { Condition } from "./next-step";
import { hasAccess } from "./status";
import { FASTEST_HUMAN_ACTION_MS } from "./timing";

type Dialog = "untried" | "refused" | "unclear" | "gone" | "maybeBack";

export interface Knowledge {
  readonly reported: CheckedStatus | null;
  readonly dialog: Dialog;
  readonly unclearAnswers: number;
}

export const NOTHING_KNOWN: Knowledge = { reported: null, dialog: "untried", unclearAnswers: 0 };

export function afterCheck(knowledge: Knowledge, status: CheckedStatus): Knowledge {
  return { ...(hasAccess(status) ? NOTHING_KNOWN : knowledge), reported: status };
}

export function afterAnswer(
  knowledge: Knowledge,
  status: CheckedStatus,
  sawDialog: boolean,
  wasRefused = knowledge.dialog === "refused",
): Knowledge {
  if (hasAccess(status) || status === "unavailable") return afterCheck(knowledge, status);
  if (status === "denied") return { reported: status, dialog: "refused", unclearAnswers: 0 };
  if (!sawDialog || wasRefused) {
    return { reported: status, dialog: "gone", unclearAnswers: 0 };
  }
  return { reported: status, dialog: "unclear", unclearAnswers: knowledge.unclearAnswers + 1 };
}

export function afterReturn(knowledge: Knowledge): Knowledge {
  return knowledge.dialog === "gone" ? { ...knowledge, dialog: "maybeBack" } : knowledge;
}

export function longestSilentAnswer({ unclearAnswers }: Knowledge): number {
  return FASTEST_HUMAN_ACTION_MS * (1 + unclearAnswers / 2);
}

export function statusOf(knowledge: Knowledge, isCheckCertain: boolean): PermissionStatus {
  const { reported, dialog } = knowledge;
  if (reported === null) return "unknown";
  if (isCheckCertain || hasAccess(reported) || reported === "unavailable") return reported;
  return dialog === "gone" || dialog === "maybeBack" ? "blocked" : "denied";
}

export function conditionOf(knowledge: Knowledge, isCheckCertain: boolean): Condition {
  const { reported, dialog } = knowledge;
  if (reported === null) return "askable";
  if (hasAccess(reported)) return "granted";
  if (reported === "unavailable") return "unavailable";
  if (isCheckCertain) return reported === "blocked" ? "blocked" : "askable";
  if (dialog === "gone") return "blocked";
  if (dialog === "unclear" || dialog === "maybeBack") return "doubtful";
  return reported === "blocked" ? "doubtful" : "askable";
}
