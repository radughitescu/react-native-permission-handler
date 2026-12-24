import { Platform } from "react-native";
import type { CheckedStatus, ExpoPermissionResponse } from "../types";
import { type ExpoPackage, loadPackage } from "./load-package";

export interface ExpoFunctions {
  check: () => Promise<ExpoPermissionResponse>;
  request: () => Promise<ExpoPermissionResponse>;
}

interface Source {
  from: ExpoPackage;
  check: readonly string[];
  request: readonly string[];
  args?: readonly unknown[];
  isUnusedOnAndroid?: boolean;
}

interface Picker {
  from: ExpoPackage;
  open: readonly string[];
}

const STANDARD = {
  check: ["getPermissionsAsync"],
  request: ["requestPermissionsAsync"],
} as const;

const CALENDAR: Source = {
  from: "expo-calendar",
  check: ["getCalendarPermissions", "getCalendarPermissionsAsync"],
  request: ["requestCalendarPermissions", "requestCalendarPermissionsAsync"],
};

const MEDIA_LIBRARY: Source = { from: "expo-media-library", ...STANDARD };

const IMAGE_PICKER_LIBRARY: Source = {
  from: "expo-image-picker",
  check: ["getMediaLibraryPermissionsAsync"],
  request: ["requestMediaLibraryPermissionsAsync"],
};

export const EXPO_SOURCES = new Map<string, readonly Source[]>([
  [
    "camera",
    [
      {
        from: "expo-camera",
        check: ["Camera.getCameraPermissionsAsync"],
        request: ["Camera.requestCameraPermissionsAsync"],
      },
      {
        from: "expo-image-picker",
        check: ["getCameraPermissionsAsync"],
        request: ["requestCameraPermissionsAsync"],
      },
    ],
  ],
  [
    "microphone",
    [
      {
        from: "expo-camera",
        check: ["Camera.getMicrophonePermissionsAsync"],
        request: ["Camera.requestMicrophonePermissionsAsync"],
      },
      {
        from: "expo-audio",
        check: ["getRecordingPermissionsAsync"],
        request: ["requestRecordingPermissionsAsync"],
      },
      {
        from: "expo-speech-recognition",
        check: ["ExpoSpeechRecognitionModule.getMicrophonePermissionsAsync"],
        request: ["ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync"],
      },
      {
        from: "expo-av",
        check: ["Audio.getPermissionsAsync"],
        request: ["Audio.requestPermissionsAsync"],
      },
    ],
  ],
  ["photos", [MEDIA_LIBRARY, IMAGE_PICKER_LIBRARY]],
  ["videos", [MEDIA_LIBRARY, IMAGE_PICKER_LIBRARY]],
  [
    "photosAddOnly",
    [
      { ...MEDIA_LIBRARY, args: [true] },
      { ...IMAGE_PICKER_LIBRARY, args: [true], isUnusedOnAndroid: true },
    ],
  ],
  ["contacts", [{ from: "expo-contacts", ...STANDARD }]],
  ["calendar", [CALENDAR]],
  ["calendarWriteOnly", [{ ...CALENDAR, args: [true] }]],
  [
    "reminders",
    [
      {
        from: "expo-calendar",
        check: ["getRemindersPermissions", "getRemindersPermissionsAsync"],
        request: ["requestRemindersPermissions", "requestRemindersPermissionsAsync"],
      },
    ],
  ],
  [
    "location",
    [
      {
        from: "expo-location",
        check: ["getForegroundPermissionsAsync"],
        request: ["requestForegroundPermissionsAsync"],
      },
    ],
  ],
  [
    "backgroundLocation",
    [
      {
        from: "expo-location",
        check: ["getBackgroundPermissionsAsync"],
        request: ["requestBackgroundPermissionsAsync"],
      },
    ],
  ],
  ["notifications", [{ from: "expo-notifications", ...STANDARD }]],
  [
    "motion",
    [
      {
        from: "expo-sensors",
        check: ["Pedometer.getPermissionsAsync"],
        request: ["Pedometer.requestPermissionsAsync"],
      },
    ],
  ],
  [
    "speechRecognition",
    [
      {
        from: "expo-speech-recognition",
        check: ["ExpoSpeechRecognitionModule.getSpeechRecognizerPermissionsAsync"],
        request: ["ExpoSpeechRecognitionModule.requestSpeechRecognizerPermissionsAsync"],
      },
    ],
  ],
  [
    "tracking",
    [
      {
        from: "expo-tracking-transparency",
        check: ["getTrackingPermissionsAsync"],
        request: ["requestTrackingPermissionsAsync"],
      },
    ],
  ],
]);

const PHOTO_PICKER: Picker = {
  from: "expo-media-library",
  open: ["presentPermissionsPicker", "presentPermissionsPickerAsync"],
};

const PICKERS = new Map<string, Picker>([
  ["photos", PHOTO_PICKER],
  ["videos", PHOTO_PICKER],
  [
    "contacts",
    {
      from: "expo-contacts",
      open: ["Contact.presentAccessPicker", "presentAccessPicker", "presentAccessPickerAsync"],
    },
  ],
]);

const APPROXIMATE = new Set<unknown>(["reduced", "coarse"]);

function readProperty(owner: unknown, name: string): unknown {
  const hasProperties =
    (typeof owner === "object" && owner !== null) || typeof owner === "function";
  return hasProperties ? Reflect.get(owner, name) : undefined;
}

function findFunction<T>(
  module: unknown,
  paths: readonly string[],
  args: readonly unknown[] = [],
): (() => Promise<T>) | null {
  for (const path of paths) {
    let owner: unknown;
    let value = module;
    for (const name of path.split(".")) {
      owner = value;
      value = readProperty(owner, name);
    }
    if (typeof value === "function") {
      const method = value;
      return () => Reflect.apply(method, owner, args);
    }
  }
  return null;
}

function sourcesOf(step: string): readonly Source[] {
  const sources = EXPO_SOURCES.get(step) ?? [];
  return sources.filter((source) => Platform.OS !== "android" || !source.isUnusedOnAndroid);
}

export function expoPackagesFor(step: string): readonly ExpoPackage[] {
  return sourcesOf(step).map((source) => source.from);
}

export function findExpoFunctions(step: string): ExpoFunctions | null {
  for (const source of sourcesOf(step)) {
    const module = loadPackage(source.from);
    const check = findFunction<ExpoPermissionResponse>(module, source.check, source.args);
    const request = findFunction<ExpoPermissionResponse>(module, source.request, source.args);
    if (check && request) return { check, request };
  }
  return null;
}

export function findExpoPicker(name: string): (() => Promise<unknown>) | null {
  const picker = PICKERS.get(name);
  return picker ? findFunction<unknown>(loadPackage(picker.from), picker.open) : null;
}

export function readExpoStatus(response: ExpoPermissionResponse): CheckedStatus {
  const { status, canAskAgain, accessPrivileges, ios, android } = response;
  if (status === "limited") return "limited";
  if (status === "granted") {
    const isPartial =
      accessPrivileges === "limited" || APPROXIMATE.has(readProperty(ios ?? android, "accuracy"));
    return isPartial ? "limited" : "granted";
  }
  if (status !== "undetermined" && status !== "denied") return "unavailable";
  return canAskAgain ? "denied" : "blocked";
}
