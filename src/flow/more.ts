import { Platform } from "react-native";
import { LONGEST_SILENCE_MS } from "../core/timing";
import { currentSystem } from "../system/current-system";
import { reportMistake } from "../system/warn-once";
import type { AnyPermission } from "../types";
import { checkAll, nameOf, openSettingsFor, uniqueSteps } from "./actions";
import { watchForeground } from "./foreground";
import { takeTurn } from "./turns";

export interface MoreRequest {
  result: Promise<void>;
  isOver: () => boolean;
}

async function isLimited(permission: AnyPermission): Promise<boolean> {
  return (await checkAll([permission])) === "limited";
}

async function isGranted(permission: AnyPermission): Promise<boolean> {
  return (await checkAll([permission])) === "granted";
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
    return new Promise((resolve) => {
      const end = (isEnough: boolean) => {
        watch.stop();
        turn.release();
        resolve(isEnough);
      };
      const watch = watchForeground(LONGEST_SILENCE_MS, () => {
        if (Platform.OS === "android") return end(true);
        isOver = true;
        turn.release();
      });
      void openPicker(permission).then(end);
    });
  }

  async function run(): Promise<void> {
    const wereLimited = await Promise.all(permissions.map(isLimited));
    const notGranted = new Set<string>();
    const onlyInSettings: AnyPermission[] = [];
    for (const permission of permissions.filter((_, index) => wereLimited[index])) {
      const names = uniqueSteps([permission]).flatMap((step) => step.asksFor);
      if (names.some((name) => notGranted.has(name)) || (await isGranted(permission))) continue;
      if (!(await openInTurn(permission))) onlyInSettings.push(permission);
      if (!(await isGranted(permission))) for (const name of names) notGranted.add(name);
    }
    if (onlyInSettings.length > 0) await openSettingsFor(onlyInSettings);
  }

  const result = run().finally(() => {
    isOver = true;
  });
  return { result, isOver: () => isOver };
}
