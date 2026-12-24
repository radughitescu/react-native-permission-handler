import { PermissionsAndroid, type TurboModule, TurboModuleRegistry } from "react-native";
import { combineStatuses } from "../core/status";
import type { CheckedStatus } from "../types";
import type { NativePermissions } from "./load-package";
import { NOTIFICATIONS, type NativeRequest } from "./native-plan";
import { giveHint } from "./warn-once";

export interface NativeFunctions {
  check: () => Promise<CheckedStatus>;
  request: () => Promise<CheckedStatus>;
}

interface AndroidPermissions {
  check(permission: string): Promise<boolean>;
  requestMultiple(permissions: readonly string[]): Promise<Record<string, string>>;
}

interface AndroidMemory extends TurboModule {
  shouldShowRequestPermissionRationale(permission: string): Promise<boolean>;
}

const ANDROID_ANSWERS = new Map<string | undefined, CheckedStatus>([
  ["granted", "granted"],
  ["denied", "denied"],
  ["never_ask_again", "blocked"],
]);

const PODFILE_ENTRIES = new Map([
  [NOTIFICATIONS, "Notifications"],
  ["FACE_ID", "FaceID"],
  ["STOREKIT", "StoreKit"],
]);

export function podfileEntry(nativeName: string): string {
  const name = nativeName.replace("ios.permission.", "");
  const words = name.split("_").map((word) => word.charAt(0) + word.slice(1).toLowerCase());
  return PODFILE_ENTRIES.get(name) ?? words.join("");
}

function namesToCompare({ partialUnless }: NativeRequest): string[] {
  return partialUnless ? [partialUnless] : [];
}

function namesToCheck(plan: NativeRequest): string[] {
  return [...plan.ask, ...namesToCompare(plan)];
}

function combine(
  { needed, partial, partialUnless }: NativeRequest,
  statuses: Record<string, CheckedStatus>,
): CheckedStatus {
  const isGranted = (name: string | undefined) => name && statuses[name] === "granted";
  const status = combineStatuses(needed.map((name) => statuses[name] ?? "unavailable"));
  if (status === "granted" || status === "limited") return status;
  if (isGranted(partial) && !isGranted(partialUnless)) return "limited";
  return status === "unknown" ? "unavailable" : status;
}

function isHandlerMissing(error: unknown): boolean {
  return (
    error instanceof Error && Reflect.get(error, "code") === "notifications_handler_not_set_up"
  );
}

export function askNativePermissions(
  rnp: NativePermissions,
  name: string,
  plan: NativeRequest,
  os: string,
): NativeFunctions {
  async function readNotifications(
    read: () => Promise<{ status: CheckedStatus }>,
  ): Promise<CheckedStatus> {
    try {
      return (await read()).status;
    } catch (error) {
      if (isHandlerMissing(error)) return "unavailable";
      throw error;
    }
  }

  async function readAccuracy(status: CheckedStatus): Promise<CheckedStatus> {
    if (os !== "ios" || name !== "location" || status !== "granted") return status;
    const accuracy = await rnp.checkLocationAccuracy?.().catch(() => "full");
    return accuracy === "reduced" ? "limited" : "granted";
  }

  function explain(status: CheckedStatus): CheckedStatus {
    const [nativeName = name] = plan.needed;
    if (os === "ios" && status === "unavailable") {
      giveHint(
        "unavailable-on-ios",
        `"${name}" is unavailable. If this device supports it, react-native-permissions was built without it: add "${podfileEntry(nativeName)}" to setup_permissions in the Podfile, or to iosPermissions of its config plugin, and rebuild the app.`,
      );
    }
    return status;
  }

  async function askAndCompare(): Promise<CheckedStatus> {
    const answers = await rnp.requestMultiple([...plan.ask]);
    const names = namesToCompare(plan);
    const others = names.length > 0 ? await rnp.checkMultiple(names) : {};
    return combine(plan, { ...others, ...answers });
  }

  const isNotifications = plan.needed.includes(NOTIFICATIONS);
  return {
    async check() {
      const status = isNotifications
        ? await readNotifications(() => rnp.checkNotifications())
        : combine(plan, await rnp.checkMultiple(namesToCheck(plan)));
      return explain(await readAccuracy(status));
    },
    async request() {
      const status = isNotifications
        ? await readNotifications(() => rnp.requestNotifications(["alert", "badge", "sound"]))
        : await askAndCompare();
      return explain(await readAccuracy(status));
    },
  };
}

export async function remembersRefusal(names: readonly string[]): Promise<boolean | undefined> {
  if (names.length === 0) return undefined;
  try {
    const memory = TurboModuleRegistry.get<AndroidMemory>("PermissionsAndroid");
    if (!memory) return undefined;
    const answers = names.map((name) => memory.shouldShowRequestPermissionRationale(name));
    return (await Promise.all(answers)).includes(true);
  } catch {
    return undefined;
  }
}

export function askAndroid(plan: NativeRequest): NativeFunctions {
  const android: AndroidPermissions = PermissionsAndroid;

  async function checkNames(names: readonly string[]): Promise<Record<string, CheckedStatus>> {
    const statuses: Record<string, CheckedStatus> = {};
    for (const name of names) statuses[name] = (await android.check(name)) ? "granted" : "denied";
    return statuses;
  }

  return {
    check: async () => combine(plan, await checkNames(namesToCheck(plan))),
    async request() {
      const answers = await android.requestMultiple(plan.ask);
      const statuses = await checkNames(namesToCompare(plan));
      for (const name of plan.ask) statuses[name] = ANDROID_ANSWERS.get(answers[name]) ?? "denied";
      return combine(plan, statuses);
    },
  };
}
