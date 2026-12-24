import { Linking, Platform } from "react-native";
import { FASTEST_HUMAN_ACTION_MS } from "../core/timing";
import type { AnyPermission, CheckedStatus, CustomPermission, PermissionStatus } from "../types";
import {
  type ExpoFunctions,
  expoPackagesFor,
  findExpoFunctions,
  findExpoPicker,
  readExpoStatus,
} from "./expo";
import { loadNativePermissions } from "./load-package";
import { askAndroid, askNativePermissions, remembersRefusal } from "./native";
import { NOTIFICATIONS, type NativePlan, nativePlan, stepsOf } from "./native-plan";
import { reportMistake } from "./warn-once";

export type DialogProof = "status" | "absence" | "time";

export interface SystemAnswer {
  status: CheckedStatus;
  sawDialog?: boolean;
  wasRefused?: boolean;
}

export interface SystemStep {
  id: string;
  name: string;
  dialogProof: DialogProof;
  mayTakeLong?: boolean;
  asksFor: readonly string[];
  manifestNames: readonly string[];
  check: () => PermissionStatus | Promise<CheckedStatus>;
  request: () => Promise<SystemAnswer>;
}

const KNOWN_NAMES = [
  "camera",
  "microphone",
  "photos",
  "photosAddOnly",
  "videos",
  "contacts",
  "calendar",
  "calendarWriteOnly",
  "reminders",
  "location",
  "backgroundLocation",
  "notifications",
  "bluetooth",
  "motion",
  "speechRecognition",
  "tracking",
];

const BACKGROUND_LOCATION = "android.permission.ACCESS_BACKGROUND_LOCATION";
const WIDENED_BY_ANDROID = new Set(["photos", "videos", "location"]);
const WIDENED_BY_IOS = new Set(["photos", "videos", "contacts"]);

function platformVersion(): number {
  return Number.parseInt(String(Platform.Version), 10) || 0;
}

function dialogProof(id: string): DialogProof {
  if (Platform.OS === "android") return "time";
  return Platform.OS === "ios" && id === "backgroundLocation" ? "absence" : "status";
}

function manifestNames(plan: NativePlan | null): readonly string[] {
  if (Platform.OS !== "android" || plan === null || typeof plan === "string") return [];
  if (!plan.needed.includes(NOTIFICATIONS)) return plan.needed;
  return platformVersion() >= 33 ? ["android.permission.POST_NOTIFICATIONS"] : [];
}

function settledStep(id: string, status: CheckedStatus, explain = () => {}): SystemStep {
  const check = async () => {
    explain();
    return status;
  };
  return {
    id,
    name: id,
    dialogProof: "status",
    asksFor: [id],
    manifestNames: [],
    check,
    request: async () => ({ status: await check() }),
  };
}

function namesWithMemory(plan: NativePlan | null): readonly string[] {
  return manifestNames(plan).filter((name) => name !== BACKGROUND_LOCATION);
}

function askedStep(
  id: string,
  plan: NativePlan | null,
  check: () => Promise<CheckedStatus>,
  request: () => Promise<CheckedStatus>,
): SystemStep {
  const names = namesWithMemory(plan);
  return {
    id,
    name: id,
    dialogProof: dialogProof(id),
    mayTakeLong: Platform.OS !== "ios" && Platform.OS !== "android",
    asksFor: plan === null || typeof plan === "string" ? [id] : plan.ask,
    manifestNames: manifestNames(plan),
    check,
    async request() {
      const wasRefused = await remembersRefusal(names);
      const status = await request();
      const sawDialog = wasRefused || (names.length > 0 && status === "denied") || undefined;
      return { status, sawDialog, wasRefused };
    },
  };
}

function expoStep(id: string, plan: NativePlan | null, functions: ExpoFunctions): SystemStep {
  return askedStep(
    id,
    plan,
    async () => readExpoStatus(await functions.check()),
    async () => readExpoStatus(await functions.request()),
  );
}

function either(names: readonly string[]): string {
  if (names.length < 3) return names.join(" or ");
  return `${names.slice(0, -1).join(", ")}, or ${names[names.length - 1]}`;
}

function missingStep(id: string, plan: NativePlan | null): SystemStep {
  const packages = [...expoPackagesFor(id), ...(plan ? ["react-native-permissions"] : [])];
  const isKnown = KNOWN_NAMES.includes(id) || plan !== null;
  return settledStep(id, "unavailable", () => {
    if (!isKnown) {
      reportMistake(
        "unknown-name",
        `"${id}" is not a known permission. Known names: ${KNOWN_NAMES.join(", ")}. Native names such as "android.permission.READ_SMS" work, too.`,
      );
    } else if (packages.length > 0) {
      reportMistake(
        "no-package",
        `"${id}" is unavailable, because no installed package provides it. Install ${either(packages)}, and rebuild the app.`,
      );
    }
  });
}

function isSettled(id: string, plan: NativePlan | null): plan is "granted" | "unavailable" {
  const expoInsistsOnStorage = id === "photosAddOnly" && platformVersion() < 33;
  return typeof plan === "string" && !expoInsistsOnStorage;
}

function findStep(id: string): SystemStep {
  const plan = nativePlan(id, Platform.OS, platformVersion());
  if (isSettled(id, plan)) return settledStep(id, plan);

  const expo = findExpoFunctions(id);
  if (expo) return expoStep(id, plan, expo);
  if (typeof plan === "string") return settledStep(id, plan);
  if (!plan) return missingStep(id, plan);

  const rnp = loadNativePermissions();
  if (rnp) {
    const { check, request } = askNativePermissions(rnp, id, plan, Platform.OS);
    return askedStep(id, plan, check, request);
  }
  if (Platform.OS !== "android") return missingStep(id, plan);

  const names = manifestNames(plan);
  if (names.length === 0) return settledStep(id, "granted");
  const isNotifications = plan.needed.includes(NOTIFICATIONS);
  const { check, request } = askAndroid(isNotifications ? { ask: names, needed: names } : plan);
  return askedStep(id, plan, check, request);
}

const refusedByAnswer = new Set<string>();

export function forgetAnswers(): void {
  refusedByAnswer.clear();
}

function customStep(id: string, permission: CustomPermission): SystemStep {
  return {
    id,
    name: permission.name,
    dialogProof: "status",
    mayTakeLong: true,
    asksFor: [id],
    manifestNames: [],
    async check() {
      const status = await permission.check();
      if (status === "denied" && refusedByAnswer.has(id)) return "blocked";
      refusedByAnswer.delete(id);
      return status;
    },
    async request() {
      const askedAt = Date.now();
      const status = await permission.request();
      if (status === "blocked") refusedByAnswer.add(id);
      return { status, sawDialog: Date.now() - askedAt >= FASTEST_HUMAN_ACTION_MS };
    },
  };
}

export function stepIdsOf(permission: AnyPermission): readonly string[] {
  return typeof permission === "string" ? stepsOf(permission) : [`own:${permission.name}`];
}

export function findSteps(permission: AnyPermission): readonly SystemStep[] {
  if (typeof permission === "string") return stepsOf(permission).map(findStep);

  const { name } = permission;
  const id = `own:${name}`;
  if ("expoModule" in permission) {
    const { expoModule } = permission;
    const step = expoStep(id, null, {
      check: () => expoModule.getPermissionsAsync(),
      request: () => expoModule.requestPermissionsAsync(),
    });
    return [{ ...step, name }];
  }
  return [customStep(id, permission)];
}

export async function openSystemSettings(names: readonly string[]): Promise<void> {
  const onlyNotifications = names.length > 0 && names.every((name) => name === NOTIFICATIONS);
  const rnp = onlyNotifications ? loadNativePermissions() : null;
  await (rnp ? rnp.openSettings("notifications") : Linking.openSettings());
}

function findNativePicker(name: string): (() => Promise<void>) | undefined {
  const rnp = Platform.OS === "ios" ? loadNativePermissions() : null;
  if (name === "photos" || name === "videos") return rnp?.openPhotoPicker;
  return name === "contacts" ? rnp?.openContactPicker : undefined;
}

export function canWiden(name: string): boolean {
  return (Platform.OS === "android" ? WIDENED_BY_ANDROID : WIDENED_BY_IOS).has(name);
}

export async function openWiderAccess(name: string): Promise<boolean> {
  const isAndroid = Platform.OS === "android";
  const askAgain = isAndroid && canWiden(name) ? findStep(name).request : null;
  const open = findExpoPicker(name) ?? findNativePicker(name) ?? askAgain;
  if (!open) return false;
  const plan = nativePlan(name, Platform.OS, platformVersion());
  const wasRefused = await remembersRefusal(namesWithMemory(plan));
  const startedAt = Date.now();
  await open();
  return !isAndroid || wasRefused || Date.now() - startedAt >= FASTEST_HUMAN_ACTION_MS;
}
