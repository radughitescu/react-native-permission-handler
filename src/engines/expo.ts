import { Linking } from "react-native";
import type { PermissionEngine, PermissionMetadata, PermissionStatus } from "../types";
import { type ExpoModuleName, loadExpoModule } from "./expo-modules";

export type LocationAccuracy = "full" | "reduced";

const LOCATION_ACCURACIES = new Map<unknown, LocationAccuracy>([
  ["full", "full"],
  ["reduced", "reduced"],
  ["fine", "full"],
  ["coarse", "reduced"],
]);

type ExpoPermissionResponse = {
  status: string;
  canAskAgain: boolean;
  accessPrivileges?: "all" | "limited" | "none";
  ios?: object;
  android?: object;
};

/**
 * The Expo engine extends `PermissionEngine` with metadata readers for
 * Expo-specific response fields that don't fit the `PermissionStatus` union.
 */
export interface ExpoEngine extends PermissionEngine {
  getLastLocationAccuracy(): LocationAccuracy | null;
  requestFullAccess(permission: string): Promise<PermissionStatus>;
}

/**
 * An Expo module with standard permission methods (getPermissionsAsync/requestPermissionsAsync).
 * Works with: expo-media-library, expo-notifications, expo-contacts, expo-brightness,
 * expo-screen-capture, expo-cellular, expo-av, expo-sensors, expo-maps.
 */
export interface ExpoPermissionModule {
  getPermissionsAsync: () => Promise<ExpoPermissionResponse>;
  requestPermissionsAsync: () => Promise<ExpoPermissionResponse>;
}

/**
 * Explicit get/request function pair for modules with non-standard method names.
 * Use this for: expo-camera, expo-location, expo-calendar, expo-image-picker,
 * expo-tracking-transparency, expo-audio.
 */
export interface ExpoPermissionFunctions {
  get: () => Promise<ExpoPermissionResponse>;
  request: () => Promise<ExpoPermissionResponse>;
}

export type ExpoPermissionEntry = ExpoPermissionModule | ExpoPermissionFunctions;

export interface ExpoEngineConfig {
  permissions?: Record<string, ExpoPermissionEntry>;
  fullAccessPickers?: Record<string, () => Promise<unknown>>;
}

function resolveEntry(entry: ExpoPermissionEntry): ExpoPermissionFunctions {
  if ("get" in entry && "request" in entry) {
    return entry;
  }
  return {
    get: () => entry.getPermissionsAsync(),
    request: () => entry.requestPermissionsAsync(),
  };
}

function mapExpoStatus(result: ExpoPermissionResponse): PermissionStatus {
  if (result.status === "limited") return "limited";
  if (result.status === "granted") {
    return result.accessPrivileges === "limited" ? "limited" : "granted";
  }
  if (result.status === "undetermined") return "denied";
  if (result.status === "denied") {
    return result.canAskAgain ? "denied" : "blocked";
  }
  return "unavailable";
}

interface ExpoSource {
  module: ExpoModuleName;
  get: readonly string[];
  request: readonly string[];
}

const STANDARD_FUNCTIONS = {
  get: ["getPermissionsAsync"],
  request: ["requestPermissionsAsync"],
} as const;

const FOREGROUND_LOCATION: ExpoSource = {
  module: "expo-location",
  get: ["getForegroundPermissionsAsync"],
  request: ["requestForegroundPermissionsAsync"],
};

const IMAGE_PICKER_CAMERA: ExpoSource = {
  module: "expo-image-picker",
  get: ["getCameraPermissionsAsync"],
  request: ["requestCameraPermissionsAsync"],
};

const IMAGE_PICKER_LIBRARY: ExpoSource = {
  module: "expo-image-picker",
  get: ["getMediaLibraryPermissionsAsync"],
  request: ["requestMediaLibraryPermissionsAsync"],
};

const AUDIO_RECORDING: ExpoSource = {
  module: "expo-audio",
  get: ["getRecordingPermissionsAsync"],
  request: ["requestRecordingPermissionsAsync"],
};

const AV_AUDIO: ExpoSource = {
  module: "expo-av",
  get: ["Audio.getPermissionsAsync"],
  request: ["Audio.requestPermissionsAsync"],
};

const SOURCES: Record<string, readonly ExpoSource[]> = {
  camera: [
    {
      module: "expo-camera",
      get: ["Camera.getCameraPermissionsAsync"],
      request: ["Camera.requestCameraPermissionsAsync"],
    },
    IMAGE_PICKER_CAMERA,
  ],
  microphone: [
    {
      module: "expo-camera",
      get: ["Camera.getMicrophonePermissionsAsync"],
      request: ["Camera.requestMicrophonePermissionsAsync"],
    },
    AUDIO_RECORDING,
    AV_AUDIO,
  ],
  location: [FOREGROUND_LOCATION],
  locationForeground: [FOREGROUND_LOCATION],
  locationBackground: [
    {
      module: "expo-location",
      get: ["getBackgroundPermissionsAsync"],
      request: ["requestBackgroundPermissionsAsync"],
    },
  ],
  notifications: [{ module: "expo-notifications", ...STANDARD_FUNCTIONS }],
  contacts: [{ module: "expo-contacts", ...STANDARD_FUNCTIONS }],
  calendar: [
    {
      module: "expo-calendar",
      get: ["getCalendarPermissions", "getCalendarPermissionsAsync"],
      request: ["requestCalendarPermissions", "requestCalendarPermissionsAsync"],
    },
  ],
  reminders: [
    {
      module: "expo-calendar",
      get: ["getRemindersPermissions", "getRemindersPermissionsAsync"],
      request: ["requestRemindersPermissions", "requestRemindersPermissionsAsync"],
    },
  ],
  mediaLibrary: [{ module: "expo-media-library", ...STANDARD_FUNCTIONS }, IMAGE_PICKER_LIBRARY],
  imagePickerCamera: [IMAGE_PICKER_CAMERA],
  imagePickerMediaLibrary: [IMAGE_PICKER_LIBRARY],
  tracking: [
    {
      module: "expo-tracking-transparency",
      get: ["getTrackingPermissionsAsync"],
      request: ["requestTrackingPermissionsAsync"],
    },
  ],
  brightness: [{ module: "expo-brightness", ...STANDARD_FUNCTIONS }],
  audioRecording: [AUDIO_RECORDING],
  audio: [AV_AUDIO],
  screenCapture: [{ module: "expo-screen-capture", ...STANDARD_FUNCTIONS }],
  cellular: [{ module: "expo-cellular", ...STANDARD_FUNCTIONS }],
  pedometer: [
    {
      module: "expo-sensors",
      get: ["Pedometer.getPermissionsAsync"],
      request: ["Pedometer.requestPermissionsAsync"],
    },
  ],
  accelerometer: [
    {
      module: "expo-sensors",
      get: ["Accelerometer.getPermissionsAsync"],
      request: ["Accelerometer.requestPermissionsAsync"],
    },
  ],
};

interface ExpoPicker {
  module: ExpoModuleName;
  present: readonly string[];
}

const PHOTO_PICKER: ExpoPicker = {
  module: "expo-media-library",
  present: ["presentPermissionsPicker", "presentPermissionsPickerAsync"],
};

const PICKERS: Record<string, ExpoPicker> = {
  mediaLibrary: PHOTO_PICKER,
  imagePickerMediaLibrary: PHOTO_PICKER,
  contacts: {
    module: "expo-contacts",
    present: ["Contact.presentAccessPicker", "presentAccessPicker", "presentAccessPickerAsync"],
  },
};

export const Permissions = {
  CAMERA: "camera",
  MICROPHONE: "microphone",
  CONTACTS: "contacts",
  CALENDARS: "calendar",
  LOCATION_WHEN_IN_USE: "locationForeground",
  LOCATION_ALWAYS: "locationBackground",
  PHOTO_LIBRARY: "mediaLibrary",
  MOTION: "pedometer",
  NOTIFICATIONS: "notifications",
  IOS: {
    APP_TRACKING_TRANSPARENCY: "tracking",
    REMINDERS: "reminders",
  },
  BUNDLES: {
    LOCATION_BACKGROUND: ["locationForeground", "locationBackground"],
  },
} as const;

function readProperty(owner: unknown, name: string): unknown {
  const hasProperties =
    (typeof owner === "object" && owner !== null) || typeof owner === "function";
  return hasProperties ? Reflect.get(owner, name) : undefined;
}

function findFunction<T>(module: unknown, paths: readonly string[]): (() => Promise<T>) | null {
  for (const path of paths) {
    let owner: unknown;
    let value = module;
    for (const name of path.split(".")) {
      owner = value;
      value = readProperty(owner, name);
    }
    if (typeof value === "function") {
      const method = value;
      return () => Reflect.apply(method, owner, []);
    }
  }
  return null;
}

function warnUnavailable(permission: string): void {
  if (process.env.NODE_ENV === "production") return;
  const packages = SOURCES[permission]?.map((source) => source.module);
  console.warn(
    packages
      ? `[react-native-permission-handler] "${permission}" is unavailable: no installed Expo module provides it. Install ${packages.join(" or ")} and rebuild the app.`
      : `[react-native-permission-handler] "${permission}" is not a permission the Expo engine knows. Known keys: ${Object.keys(SOURCES).join(", ")}.`,
  );
}

function discoverFunctions(permission: string): ExpoPermissionFunctions | null {
  for (const source of SOURCES[permission] ?? []) {
    const module = loadExpoModule(source.module);
    const get = findFunction<ExpoPermissionResponse>(module, source.get);
    const request = findFunction<ExpoPermissionResponse>(module, source.request);
    if (get && request) return { get, request };
  }
  warnUnavailable(permission);
  return null;
}

function discoverPicker(permission: string): (() => Promise<unknown>) | null {
  const picker = PICKERS[permission];
  return picker ? findFunction<unknown>(loadExpoModule(picker.module), picker.present) : null;
}

/**
 * Create an Expo permission engine.
 *
 * With no arguments, auto-discovers installed Expo permission modules:
 *   createExpoEngine()
 *
 * With config, user permissions are merged on top of discovered defaults:
 *   createExpoEngine({ permissions: { camera: { get: ..., request: ... } } })
 */
export function createExpoEngine(config?: ExpoEngineConfig): ExpoEngine {
  const resolved = new Map<string, ExpoPermissionFunctions | null>();
  let lastLocationAccuracy: LocationAccuracy | null = null;

  const locationPermissionKeys = new Set(["locationForeground", "locationBackground", "location"]);

  function captureLocationAccuracy(permission: string, response: ExpoPermissionResponse): void {
    if (!locationPermissionKeys.has(permission)) return;
    const answer = readProperty(response.ios ?? response.android, "accuracy");
    lastLocationAccuracy = LOCATION_ACCURACIES.get(answer) ?? lastLocationAccuracy;
  }

  function functionsFor(permission: string): ExpoPermissionFunctions | null {
    const known = resolved.get(permission);
    if (known !== undefined) return known;
    const custom = config?.permissions?.[permission];
    const functions = custom ? resolveEntry(custom) : discoverFunctions(permission);
    resolved.set(permission, functions);
    return functions;
  }

  async function run(permission: string, method: "get" | "request"): Promise<PermissionStatus> {
    const functions = functionsFor(permission);
    if (!functions) return "unavailable";
    const response = await functions[method]();
    captureLocationAccuracy(permission, response);
    return mapExpoStatus(response);
  }

  return {
    check(permission: string): Promise<PermissionStatus> {
      return run(permission, "get");
    },

    request(permission: string): Promise<PermissionStatus> {
      return run(permission, "request");
    },

    async requestFullAccess(permission: string): Promise<PermissionStatus> {
      const picker = config?.fullAccessPickers?.[permission] ?? discoverPicker(permission);
      if (!picker) {
        throw new Error(
          `[react-native-permission-handler] requestFullAccess is not available for "${permission}" on the Expo engine. Install expo-media-library (photos) or expo-contacts (contacts, iOS 18+), or pass a picker via config.fullAccessPickers.`,
        );
      }
      await picker();
      return run(permission, "get");
    },

    getLastLocationAccuracy(): LocationAccuracy | null {
      return lastLocationAccuracy;
    },

    getMetadata(): PermissionMetadata {
      return lastLocationAccuracy ? { locationAccuracy: lastLocationAccuracy } : {};
    },

    async openSettings(_permission?: string): Promise<void> {
      await Linking.openSettings();
    },
  };
}
