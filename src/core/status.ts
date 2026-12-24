import type { PermissionStatus } from "../types";

const FROM_BEST_TO_WORST: readonly PermissionStatus[] = [
  "granted",
  "limited",
  "denied",
  "blocked",
  "unavailable",
  "unknown",
];

export function hasAccess(status: PermissionStatus): status is "granted" | "limited" {
  return status === "granted" || status === "limited";
}

export function combineStatuses(statuses: readonly PermissionStatus[]): PermissionStatus {
  if (statuses.length === 0) return "unknown";
  return statuses.reduce((worst, status) =>
    FROM_BEST_TO_WORST.indexOf(status) > FROM_BEST_TO_WORST.indexOf(worst) ? status : worst,
  );
}
