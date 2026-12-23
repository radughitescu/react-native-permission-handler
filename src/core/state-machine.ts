import type { PermissionFlowEvent, PermissionFlowState, PermissionStatus } from "../types";
import { hasAccess } from "./access";

const REQUESTABLE_STATES: ReadonlySet<PermissionFlowState> = new Set<PermissionFlowState>([
  "idle",
  "checking",
  "prePrompt",
  "denied",
  "blocked",
  "blockedPrompt",
  "openingSettings",
  "recheckingAfterSettings",
]);

function sync(state: PermissionFlowState, status: PermissionStatus): PermissionFlowState {
  if (state === "requesting" && !hasAccess(status)) return state;

  switch (status) {
    case "granted":
    case "limited":
    case "unavailable":
      return status;
    case "denied":
      return hasSettledWithoutPrompt(state) ? "prePrompt" : state;
    case "blocked":
      if (hasSettledWithoutPrompt(state)) return "blockedPrompt";
      return state === "prePrompt" ? "blocked" : state;
    default:
      return state;
  }
}

function hasSettledWithoutPrompt(state: PermissionFlowState): boolean {
  return state === "granted" || state === "limited" || state === "unavailable";
}

export function transition(
  state: PermissionFlowState,
  event: PermissionFlowEvent,
): PermissionFlowState {
  if (event.type === "RESET") return "idle";
  if (event.type === "REQUEST") return REQUESTABLE_STATES.has(state) ? "requesting" : state;
  if (event.type === "SYNC") return sync(state, event.status);

  switch (state) {
    case "idle":
      if (event.type === "CHECK") return "checking";
      return state;

    case "checking":
      if (event.type === "CHECK_RESULT") {
        switch (event.status) {
          case "granted":
            return "granted";
          case "limited":
            return "limited";
          case "denied":
            return "prePrompt";
          case "blocked":
            return "blockedPrompt";
          case "unavailable":
            return "unavailable";
          default:
            return state;
        }
      }
      return state;

    case "prePrompt":
      if (event.type === "PRE_PROMPT_CONFIRM") return "requesting";
      if (event.type === "PRE_PROMPT_DISMISS") return "denied";
      if (event.type === "CHECK") return "checking";
      return state;

    case "requesting":
      if (event.type === "REQUEST_RESULT") {
        switch (event.status) {
          case "granted":
            return "granted";
          case "limited":
            return "limited";
          case "denied":
            return "denied";
          case "blocked":
            return event.justDenied ? "blocked" : "blockedPrompt";
          case "unavailable":
            return "unavailable";
          default:
            return state;
        }
      }
      return state;

    case "blockedPrompt":
      if (event.type === "OPEN_SETTINGS") return "openingSettings";
      if (event.type === "BLOCKED_PROMPT_DISMISS") return "denied";
      if (event.type === "CHECK") return "checking";
      return state;

    case "openingSettings":
      if (event.type === "SETTINGS_RETURN") return "recheckingAfterSettings";
      return state;

    case "recheckingAfterSettings":
      if (event.type === "RECHECK_RESULT") {
        switch (event.status) {
          case "granted":
            return "granted";
          case "limited":
            return "limited";
          case "blocked":
            return "blockedPrompt";
          case "denied":
            return "blockedPrompt";
          case "unavailable":
            return "unavailable";
          default:
            return state;
        }
      }
      return state;

    case "granted":
    case "limited":
    case "denied":
    case "blocked":
    case "unavailable":
      if (event.type === "CHECK") return "checking";
      if (event.type === "REFRESH") return "requesting";
      return state;

    default:
      return state;
  }
}
