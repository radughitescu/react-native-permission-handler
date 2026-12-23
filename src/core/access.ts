import type { PermissionFlowState, PermissionStatus } from "../types";

export function hasAccess(value: PermissionStatus | PermissionFlowState): boolean {
  return value === "granted" || value === "limited";
}
