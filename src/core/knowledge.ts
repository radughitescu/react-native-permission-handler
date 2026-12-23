import type { CheckedStatus, PermissionStatus } from "../types";
import type { Condition } from "./next-step";
import { hasAccess } from "./status";

export interface Knowledge {
  readonly reported: CheckedStatus | null;
  readonly wasRefused: boolean;
  readonly isBlocked: boolean;
  readonly isDoubtful: boolean;
}

export const NOTHING_KNOWN: Knowledge = {
  reported: null,
  wasRefused: false,
  isBlocked: false,
  isDoubtful: false,
};

export function afterCheck(knowledge: Knowledge, status: CheckedStatus): Knowledge {
  return { ...(hasAccess(status) ? NOTHING_KNOWN : knowledge), reported: status };
}

export function afterAnswer(
  knowledge: Knowledge,
  status: CheckedStatus,
  sawDialog: boolean,
): Knowledge {
  if (hasAccess(status) || status === "unavailable") return afterCheck(knowledge, status);
  const isBlocked = status === "blocked" && (!sawDialog || knowledge.wasRefused);
  return {
    reported: status,
    wasRefused: true,
    isBlocked,
    isDoubtful: status === "blocked" && !isBlocked,
  };
}

export function afterReturn(knowledge: Knowledge): Knowledge {
  return knowledge.isBlocked ? { ...knowledge, isDoubtful: true } : knowledge;
}

export function statusOf(knowledge: Knowledge, isCheckCertain: boolean): PermissionStatus {
  const { reported, isBlocked } = knowledge;
  if (reported === null) return "unknown";
  if (isCheckCertain || hasAccess(reported) || reported === "unavailable") return reported;
  return isBlocked ? "blocked" : "denied";
}

export function conditionOf(knowledge: Knowledge, isCheckCertain: boolean): Condition {
  const { reported, isBlocked, isDoubtful } = knowledge;
  if (reported === null) return "askable";
  if (hasAccess(reported)) return "granted";
  if (reported === "unavailable") return "unavailable";
  if (isCheckCertain) return reported === "blocked" ? "blocked" : "askable";
  if (isDoubtful) return "doubtful";
  if (isBlocked) return "blocked";
  return reported === "blocked" ? "doubtful" : "askable";
}
