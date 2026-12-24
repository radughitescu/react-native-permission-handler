import type { CheckedStatus } from "../types";

export interface NativePermissions {
  checkMultiple(permissions: string[]): Promise<Record<string, CheckedStatus>>;
  requestMultiple(permissions: string[]): Promise<Record<string, CheckedStatus>>;
  checkNotifications(): Promise<{ status: CheckedStatus }>;
  requestNotifications(
    options: ("alert" | "badge" | "sound")[],
  ): Promise<{ status: CheckedStatus }>;
  checkLocationAccuracy?(): Promise<"full" | "reduced">;
  openSettings(type?: "notifications"): Promise<void>;
  openPhotoPicker?(): Promise<void>;
  openContactPicker?(): Promise<void>;
}

const loaders = {
  "expo-audio": () => require("./optional/expo-audio"),
  "expo-av": () => require("./optional/expo-av"),
  "expo-calendar": () => require("./optional/expo-calendar"),
  "expo-camera": () => require("./optional/expo-camera"),
  "expo-contacts": () => require("./optional/expo-contacts"),
  "expo-image-picker": () => require("./optional/expo-image-picker"),
  "expo-location": () => require("./optional/expo-location"),
  "expo-media-library": () => require("./optional/expo-media-library"),
  "expo-notifications": () => require("./optional/expo-notifications"),
  "expo-sensors": () => require("./optional/expo-sensors"),
  "expo-speech-recognition": () => require("./optional/expo-speech-recognition"),
  "expo-tracking-transparency": () => require("./optional/expo-tracking-transparency"),
};

export type ExpoPackage = keyof typeof loaders;

export function loadPackage(name: ExpoPackage): unknown {
  return loaders[name]();
}

export function loadNativePermissions(): NativePermissions | null {
  return require("./optional/react-native-permissions");
}
