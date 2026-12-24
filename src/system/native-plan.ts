import type { KnownPermission } from "../types";

export interface NativeRequest {
  ask: readonly string[];
  needed: readonly string[];
  partial?: string;
  partialUnless?: string;
}

export type NativePlan = NativeRequest | "granted" | "unavailable";

export const NOTIFICATIONS = "notifications";

const EARLIER_STEPS = new Map<string, KnownPermission>([
  ["backgroundLocation", "location"],
  ["speechRecognition", "microphone"],
]);

export function stepsOf(name: string): readonly string[] {
  const earlier = EARLIER_STEPS.get(name);
  return earlier ? [earlier, name] : [name];
}

function ios(name: string): NativeRequest {
  const native = `ios.permission.${name}`;
  return { ask: [native], needed: [native] };
}

interface Extras {
  partial?: string;
  partialUnless?: string;
  also?: string;
}

function android(
  names: readonly string[],
  { partial, partialUnless, also }: Extras = {},
): NativeRequest {
  const native = (name: string) => `android.permission.${name}`;
  const extra = partial ?? also;
  return {
    ask: [...names, ...(extra ? [extra] : [])].map(native),
    needed: names.map(native),
    ...(partial ? { partial: native(partial) } : {}),
    ...(partialUnless ? { partialUnless: native(partialUnless) } : {}),
  };
}

function iosPlans(version: number): Record<KnownPermission, NativePlan> {
  return {
    camera: ios("CAMERA"),
    microphone: ios("MICROPHONE"),
    photos: ios("PHOTO_LIBRARY"),
    photosAddOnly: ios("PHOTO_LIBRARY_ADD_ONLY"),
    videos: ios("PHOTO_LIBRARY"),
    contacts: ios("CONTACTS"),
    calendar: ios("CALENDARS"),
    calendarWriteOnly: ios(version >= 17 ? "CALENDARS_WRITE_ONLY" : "CALENDARS"),
    reminders: ios("REMINDERS"),
    location: ios("LOCATION_WHEN_IN_USE"),
    backgroundLocation: ios("LOCATION_ALWAYS"),
    notifications: { ask: [NOTIFICATIONS], needed: [NOTIFICATIONS] },
    bluetooth: ios("BLUETOOTH"),
    motion: ios("MOTION"),
    speechRecognition: ios("SPEECH_RECOGNITION"),
    tracking: ios("APP_TRACKING_TRANSPARENCY"),
  };
}

function androidMedia(name: string, partialUnless: string, api: number): NativePlan {
  if (api < 33) return android(["READ_EXTERNAL_STORAGE"]);
  const partial = "READ_MEDIA_VISUAL_USER_SELECTED";
  return android([name], api >= 34 ? { partial, partialUnless } : {});
}

function androidPlans(api: number): Record<KnownPermission, NativePlan> {
  return {
    camera: android(["CAMERA"]),
    microphone: android(["RECORD_AUDIO"]),
    photos: androidMedia("READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", api),
    photosAddOnly: api >= 29 ? "granted" : android(["WRITE_EXTERNAL_STORAGE"]),
    videos: androidMedia("READ_MEDIA_VIDEO", "READ_MEDIA_IMAGES", api),
    contacts: android(["READ_CONTACTS"], { also: "WRITE_CONTACTS" }),
    calendar: android(["READ_CALENDAR"], { also: "WRITE_CALENDAR" }),
    calendarWriteOnly: android(["WRITE_CALENDAR"]),
    reminders: "unavailable",
    location: android(["ACCESS_FINE_LOCATION"], { partial: "ACCESS_COARSE_LOCATION" }),
    backgroundLocation: api >= 29 ? android(["ACCESS_BACKGROUND_LOCATION"]) : "granted",
    notifications: { ask: [NOTIFICATIONS], needed: [NOTIFICATIONS] },
    bluetooth:
      api >= 31
        ? android(["BLUETOOTH_SCAN", "BLUETOOTH_CONNECT"])
        : android(["ACCESS_FINE_LOCATION"], { also: "ACCESS_COARSE_LOCATION" }),
    motion: api >= 29 ? android(["ACTIVITY_RECOGNITION"]) : "granted",
    speechRecognition: "granted",
    tracking: "granted",
  };
}

export function nativePlan(name: string, os: string, version: number): NativePlan | null {
  if (name.includes(".permission.")) {
    const isForThisPlatform = os === (name.startsWith("ios.") ? "ios" : "android");
    return isForThisPlatform ? { ask: [name], needed: [name] } : "unavailable";
  }
  if (os !== "ios" && os !== "android") return null;
  const plans = os === "ios" ? iosPlans(version) : androidPlans(version);
  return new Map<string, NativePlan>(Object.entries(plans)).get(name) ?? null;
}
