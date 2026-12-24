import { Platform } from "react-native";
import { hasAccess } from "../core/status";
import { LONGEST_SILENCE_MS } from "../core/timing";
import { currentSystem } from "../system/current-system";
import { reportMistake } from "../system/warn-once";
import type { AnyPermission, PermissionStatus } from "../types";
import { checkAll, nameOf, openSettingsFor, uniqueSteps } from "./actions";
import { watchForeground } from "./foreground";
import { rememberRefusal } from "./refusals";
import { readStep } from "./statuses";
import { takeTurn } from "./turns";

export interface MoreRequest {
  result: Promise<void>;
  isOver: () => boolean;
}

async function isLimited(permission: AnyPermission): Promise<boolean> {
  return (await checkAll([permission])) === "limited";
}

async function openPicker(permission: AnyPermission): Promise<boolean> {
  try {
    const didOpen = await currentSystem().openWiderAccess(nameOf(permission));
    return didOpen || !(await isLimited(permission));
  } catch (error) {
    reportMistake("package-failed", `Asking for more of "${nameOf(permission)}" failed.`, error);
    return false;
  }
}

async function noticeRefusal(permission: AnyPermission): Promise<void> {
  const steps = uniqueSteps([permission]);
  const statuses = await Promise.all(steps.map(readStep));
  const isRefused = (status?: PermissionStatus | null) =>
    status === "denied" || status === "blocked";
  const refused = steps.filter((_, index) => isRefused(statuses[index]));
  if (refused.length > 0) rememberRefusal(refused);
}

export function startMore(
  permissions: readonly AnyPermission[],
  isGone: () => boolean,
): MoreRequest {
  let isOver = false;

  async function openInTurn(permission: AnyPermission): Promise<boolean> {
    const turn = takeTurn(() => {});
    if (!(await turn.ready) || isGone()) {
      turn.release();
      return true;
    }
    const isEnough = await new Promise<boolean>((resolve) => {
      const end = (didOpen: boolean) => {
        watch.stop();
        resolve(didOpen);
      };
      const watch = watchForeground(LONGEST_SILENCE_MS, () => {
        if (Platform.OS === "android") return end(true);
        isOver = true;
        turn.release();
      });
      void openPicker(permission).then(end);
    });
    await noticeRefusal(permission);
    turn.release();
    return isEnough;
  }

  async function run(): Promise<void> {
    const wereLimited = await Promise.all(permissions.map(isLimited));
    const stillLimited = new Set<string>();
    const onlyInSettings: AnyPermission[] = [];
    for (const permission of permissions.filter((_, index) => wereLimited[index])) {
      const names = uniqueSteps([permission]).flatMap((step) => step.asksFor);
      const wasOpened = names.some((name) => stillLimited.has(name));
      if (wasOpened || (await checkAll([permission])) === "granted") continue;
      if (!(await openInTurn(permission))) onlyInSettings.push(permission);
      const status = await checkAll([permission]);
      if (!hasAccess(status)) return;
      if (status === "limited") for (const name of names) stillLimited.add(name);
    }
    if (onlyInSettings.length > 0) await openSettingsFor(onlyInSettings);
  }

  const result = run().finally(() => {
    isOver = true;
  });
  return { result, isOver: () => isOver };
}
