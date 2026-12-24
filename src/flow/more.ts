import { Platform } from "react-native";
import { hasAccess } from "../core/status";
import { LONGEST_SILENCE_MS } from "../core/timing";
import { currentSystem } from "../system/current-system";
import { reportMistake } from "../system/warn-once";
import type { AnyPermission } from "../types";
import { checkAll, nameOf, openSettingsFor, uniqueSteps } from "./actions";
import { watchForeground } from "./foreground";
import { rememberRefusal } from "./refusals";
import { type Turn, takeTurn } from "./turns";

export interface MoreRequest {
  result: Promise<void>;
  isOver: () => boolean;
}

type Permissions = readonly AnyPermission[];

async function findLimited(permissions: Permissions): Promise<Permissions> {
  const statuses = await Promise.all(permissions.map((permission) => checkAll([permission])));
  return permissions.filter((_, index) => statuses[index] === "limited");
}

function nativeNames(permission: AnyPermission): readonly string[] {
  return uniqueSteps([permission]).flatMap((step) => step.asksFor);
}

function shareOnePicker(limited: Permissions): boolean {
  const [first = [], ...others] = limited.map(nativeNames);
  return others.every((names) => names.some((name) => first.includes(name)));
}

async function openPicker(permission: AnyPermission): Promise<boolean> {
  try {
    const didOpen = await currentSystem().openWiderAccess(nameOf(permission));
    return didOpen || (await checkAll([permission])) !== "limited";
  } catch (error) {
    reportMistake("package-failed", `Asking for more of "${nameOf(permission)}" failed.`, error);
    return false;
  }
}

export function startMore(permissions: Permissions, isGone: () => boolean): MoreRequest {
  let turn: Turn | null = null;
  let isOver = false;

  const end = () => {
    isOver = true;
    turn?.release();
  };

  function openPatiently(permission: AnyPermission): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (isEnough: boolean) => {
        watch.stop();
        resolve(isEnough);
      };
      const watch = watchForeground(LONGEST_SILENCE_MS, () => {
        if (Platform.OS === "android") finish(true);
        else end();
      });
      void openPicker(permission).then(finish);
    });
  }

  async function openAll(limited: Permissions): Promise<Permissions> {
    const stillLimited = new Set<string>();
    const onlyInSettings: AnyPermission[] = [];
    for (const permission of limited) {
      const names = nativeNames(permission);
      const wasOpened = names.some((name) => stillLimited.has(name));
      if (wasOpened || (await checkAll([permission])) === "granted") continue;
      if (isGone()) return [];
      if (!(await openPatiently(permission))) onlyInSettings.push(permission);

      const status = await checkAll([permission]);
      if (!hasAccess(status)) {
        rememberRefusal(uniqueSteps([permission]));
        return [];
      }
      if (status === "limited") for (const name of names) stillLimited.add(name);
    }
    return onlyInSettings;
  }

  async function run(): Promise<void> {
    if ((await findLimited(permissions)).length === 0) return;
    turn = takeTurn(() => {});
    await turn.ready;
    if (turn.isLost()) return;

    const limited = await findLimited(permissions);
    const canOpenAll = Platform.OS === "android" || shareOnePicker(limited);
    const onlyInSettings = canOpenAll ? await openAll(limited) : limited;
    if (onlyInSettings.length > 0 && !isGone()) await openSettingsFor(onlyInSettings);
  }

  return { result: run().finally(end), isOver: () => isOver };
}
