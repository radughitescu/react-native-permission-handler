import { Platform } from "react-native";
import { combineStatuses } from "../core/status";
import { LONGEST_SILENCE_MS } from "../core/timing";
import { currentSystem } from "../system/current-system";
import { type SystemStep, stepIdsOf } from "../system/system";
import { reportMistake } from "../system/warn-once";
import type { AnyPermission, PermissionStatus } from "../types";
import { emit } from "./config";
import { watchForeground } from "./foreground";
import { startRun } from "./run";
import { checkSteps, refreshStatuses, statusOfStep } from "./statuses";
import { takeTurn } from "./turns";

export function nameOf(permission: AnyPermission): string {
  return typeof permission === "string" ? permission : permission.name;
}

function isList<P>(value: P | readonly P[]): value is readonly P[] {
  return Array.isArray(value);
}

export function listOf<P extends AnyPermission>(permission: P | readonly P[]): readonly P[] {
  return isList(permission) ? permission : [permission];
}

export function statusOf(permissions: readonly AnyPermission[]): PermissionStatus {
  return combineStatuses(permissions.flatMap(stepIdsOf).map(statusOfStep));
}

export function uniqueSteps(permissions: readonly AnyPermission[]): readonly SystemStep[] {
  if (permissions.length === 0) {
    reportMistake(
      "empty-list",
      "The list of permissions is empty. Access to nothing is never granted: pass at least one permission.",
    );
  }
  const steps = new Map<string, SystemStep>();
  const { findSteps } = currentSystem();
  for (const step of permissions.flatMap(findSteps)) steps.set(step.id, step);
  return [...steps.values()];
}

export async function checkAll(permissions: readonly AnyPermission[]): Promise<PermissionStatus> {
  await checkSteps(uniqueSteps(permissions));
  return statusOf(permissions);
}

export async function openSettingsFor(permissions: readonly AnyPermission[]): Promise<void> {
  const names = permissions.map(nameOf);
  emit({ type: "settingsOpened", permissions: names, status: statusOf(permissions) });
  try {
    await currentSystem().openSettings(names);
  } catch (error) {
    reportMistake("package-failed", "Settings could not be opened.", error);
  }
}

async function widen(permission: AnyPermission): Promise<void> {
  try {
    if (await currentSystem().openWiderAccess(nameOf(permission))) return;
    if ((await checkAll([permission])) !== "limited") return;
  } catch (error) {
    reportMistake("package-failed", `Asking for more of "${nameOf(permission)}" failed.`, error);
  }
  await openSettingsFor([permission]);
}

export async function requestMoreOf(permissions: readonly AnyPermission[]): Promise<void> {
  for (const permission of permissions.filter((each) => statusOf([each]) === "limited")) {
    const turn = takeTurn(() => {});
    await turn.ready;
    await new Promise<void>((resolve) => {
      const watch = watchForeground(LONGEST_SILENCE_MS, () => {
        turn.release();
        if (Platform.OS === "android") resolve();
      });
      void widen(permission).then(() => {
        watch.stop();
        resolve();
      });
    });
    turn.release();
  }
  await refreshStatuses();
}

export function checkPermission(
  permission: AnyPermission | readonly AnyPermission[],
): Promise<PermissionStatus> {
  return checkAll(listOf(permission));
}

export function requestPermission(
  permission: AnyPermission | readonly AnyPermission[],
): Promise<boolean> {
  const permissions = listOf(permission);
  return startRun({
    names: permissions.map(nameOf),
    steps: uniqueSteps(permissions),
    slot: null,
    findPrompt: () => null,
    openSettings: () => {},
    isGone: () => false,
  }).result;
}
