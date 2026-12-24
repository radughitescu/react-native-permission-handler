import type { KnownPermission, PromptTexts } from "../types";

export type PromptKind = "prePrompt" | "blockedPrompt";

interface Wording {
  topic: string;
  ios: string;
  android: string;
}

const WORDINGS: Record<KnownPermission, Wording> = {
  camera: { topic: "camera", ios: "Camera", android: "Camera" },
  microphone: { topic: "microphone", ios: "Microphone", android: "Microphone" },
  photos: { topic: "photo", ios: "Photos", android: "Photos and videos" },
  photosAddOnly: { topic: "photo", ios: "Photos", android: "Photos and videos" },
  videos: { topic: "photo", ios: "Photos", android: "Photos and videos" },
  contacts: { topic: "contacts", ios: "Contacts", android: "Contacts" },
  calendar: { topic: "calendar", ios: "Calendars", android: "Calendar" },
  calendarWriteOnly: { topic: "calendar", ios: "Calendars", android: "Calendar" },
  reminders: { topic: "reminders", ios: "Reminders", android: "Reminders" },
  location: { topic: "location", ios: "Location", android: "Location" },
  backgroundLocation: {
    topic: "background location",
    ios: "Always",
    android: "Allow all the time",
  },
  notifications: { topic: "notification", ios: "Notifications", android: "Notifications" },
  bluetooth: { topic: "Bluetooth", ios: "Bluetooth", android: "Nearby devices" },
  motion: { topic: "motion", ios: "Motion & Fitness", android: "Physical activity" },
  speechRecognition: {
    topic: "speech recognition",
    ios: "Speech Recognition",
    android: "Microphone",
  },
  tracking: { topic: "tracking", ios: "Allow Tracking", android: "Tracking" },
};

const wordingByName = new Map<string, Wording>(Object.entries(WORDINGS));

const SYSTEM_BUTTON = /^\s*(allow|ok|okay|yes|grant|accept|agree)\b/i;

const GENERAL_TEXTS = {
  title: "Access is off",
  message: "To use this feature, turn on access in Settings.",
};

function list(words: readonly string[]): string {
  const unique = [...new Set(words)];
  if (unique.length < 3) return unique.join(" and ");
  return `${unique.slice(0, -1).join(", ")}, and ${unique[unique.length - 1]}`;
}

function blockedTexts(names: readonly string[], isAndroid: boolean) {
  const needsBackground = names.includes("backgroundLocation");
  const shown = needsBackground ? names.filter((name) => name !== "location") : names;
  const wordings = shown.flatMap((name) => wordingByName.get(name) ?? []);
  if (wordings.length === 0 || wordings.length < shown.length) return GENERAL_TEXTS;

  const { backgroundLocation } = WORDINGS;
  const option = isAndroid ? backgroundLocation.android : backgroundLocation.ios;
  const switches = wordings
    .filter((wording) => wording !== backgroundLocation)
    .map((wording) => (isAndroid ? wording.android : wording.ios));
  const onlyNotifications = shown.every((name) => name === "notifications");
  const goesThroughPermissions = isAndroid && !onlyNotifications;

  const steps = [
    ...(goesThroughPermissions ? ["tap Permissions in Settings"] : []),
    ...(switches.length > 0
      ? [`${goesThroughPermissions ? "allow" : "turn on"} ${list(switches)}`]
      : []),
    ...(needsBackground ? [`set Location to "${option}"`] : []),
  ];
  const topics = list(wordings.map((wording) => wording.topic));
  return {
    title: onlyNotifications
      ? "Notifications are off"
      : `${topics.charAt(0).toUpperCase()}${topics.slice(1)} access is off`,
    message: `To use this feature, ${list(steps)}${goesThroughPermissions ? "" : " in Settings"}.`,
  };
}

export function defaultTexts(
  kind: PromptKind,
  permissions: readonly string[],
  os: string,
): PromptTexts {
  if (kind === "prePrompt") {
    return { title: "", message: "", confirmLabel: "Continue", dismissLabel: "Not Now" };
  }
  return {
    ...blockedTexts(permissions, os === "android"),
    confirmLabel: "Open Settings",
    dismissLabel: "Not Now",
  };
}

export function soundsLikeSystemButton(label: string): boolean {
  return SYSTEM_BUTTON.test(label);
}
