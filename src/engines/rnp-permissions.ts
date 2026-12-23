import { Platform } from "react-native";

function p(ios: string, android: string | { below33: string; from33: string }): string {
  if (Platform.OS === "ios") return ios;
  if (typeof android === "string") return android;
  return androidApiLevel() >= 33 ? android.from33 : android.below33;
}

const permissionsBase = {
  CAMERA: p("ios.permission.CAMERA", "android.permission.CAMERA"),
  MICROPHONE: p("ios.permission.MICROPHONE", "android.permission.RECORD_AUDIO"),
  CONTACTS: p("ios.permission.CONTACTS", "android.permission.READ_CONTACTS"),
  CALENDARS: p("ios.permission.CALENDARS", "android.permission.READ_CALENDAR"),
  CALENDARS_WRITE_ONLY: p(
    "ios.permission.CALENDARS_WRITE_ONLY",
    "android.permission.WRITE_CALENDAR",
  ),
  LOCATION_WHEN_IN_USE: p(
    "ios.permission.LOCATION_WHEN_IN_USE",
    "android.permission.ACCESS_FINE_LOCATION",
  ),
  LOCATION_ALWAYS: p(
    "ios.permission.LOCATION_ALWAYS",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
  ),
  PHOTO_LIBRARY: p("ios.permission.PHOTO_LIBRARY", {
    below33: "android.permission.READ_EXTERNAL_STORAGE",
    from33: "android.permission.READ_MEDIA_IMAGES",
  }),
  PHOTO_LIBRARY_ADD_ONLY: p(
    "ios.permission.PHOTO_LIBRARY_ADD_ONLY",
    "android.permission.WRITE_EXTERNAL_STORAGE",
  ),
  MEDIA_LIBRARY: p("ios.permission.MEDIA_LIBRARY", {
    below33: "android.permission.READ_EXTERNAL_STORAGE",
    from33: "android.permission.READ_MEDIA_AUDIO",
  }),
  VIDEO_LIBRARY: p("ios.permission.PHOTO_LIBRARY", {
    below33: "android.permission.READ_EXTERNAL_STORAGE",
    from33: "android.permission.READ_MEDIA_VIDEO",
  }),
  BLUETOOTH: p("ios.permission.BLUETOOTH", "android.permission.BLUETOOTH_CONNECT"),
  SPEECH_RECOGNITION: p("ios.permission.SPEECH_RECOGNITION", "android.permission.RECORD_AUDIO"),
  MOTION: p("ios.permission.MOTION", "android.permission.ACTIVITY_RECOGNITION"),
  NOTIFICATIONS: "notifications",

  // iOS-only
  IOS: {
    APP_TRACKING_TRANSPARENCY: "ios.permission.APP_TRACKING_TRANSPARENCY",
    FACE_ID: "ios.permission.FACE_ID",
    REMINDERS: "ios.permission.REMINDERS",
    SIRI: "ios.permission.SIRI",
    STOREKIT: "ios.permission.STOREKIT",
  },

  // Android-only
  ANDROID: {
    ACCEPT_HANDOVER: "android.permission.ACCEPT_HANDOVER",
    ACCESS_COARSE_LOCATION: "android.permission.ACCESS_COARSE_LOCATION",
    ACCESS_MEDIA_LOCATION: "android.permission.ACCESS_MEDIA_LOCATION",
    ADD_VOICEMAIL: "com.android.voicemail.permission.ADD_VOICEMAIL",
    ANSWER_PHONE_CALLS: "android.permission.ANSWER_PHONE_CALLS",
    BLUETOOTH_ADVERTISE: "android.permission.BLUETOOTH_ADVERTISE",
    BLUETOOTH_SCAN: "android.permission.BLUETOOTH_SCAN",
    BODY_SENSORS: "android.permission.BODY_SENSORS",
    BODY_SENSORS_BACKGROUND: "android.permission.BODY_SENSORS_BACKGROUND",
    CALL_PHONE: "android.permission.CALL_PHONE",
    GET_ACCOUNTS: "android.permission.GET_ACCOUNTS",
    NEARBY_WIFI_DEVICES: "android.permission.NEARBY_WIFI_DEVICES",
    PROCESS_OUTGOING_CALLS: "android.permission.PROCESS_OUTGOING_CALLS",
    READ_CALL_LOG: "android.permission.READ_CALL_LOG",
    READ_EXTERNAL_STORAGE: "android.permission.READ_EXTERNAL_STORAGE",
    READ_MEDIA_AUDIO: "android.permission.READ_MEDIA_AUDIO",
    READ_MEDIA_IMAGES: "android.permission.READ_MEDIA_IMAGES",
    READ_MEDIA_VIDEO: "android.permission.READ_MEDIA_VIDEO",
    READ_MEDIA_VISUAL_USER_SELECTED: "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
    READ_PHONE_NUMBERS: "android.permission.READ_PHONE_NUMBERS",
    READ_PHONE_STATE: "android.permission.READ_PHONE_STATE",
    READ_SMS: "android.permission.READ_SMS",
    RECEIVE_MMS: "android.permission.RECEIVE_MMS",
    RECEIVE_SMS: "android.permission.RECEIVE_SMS",
    RECEIVE_WAP_PUSH: "android.permission.RECEIVE_WAP_PUSH",
    SEND_SMS: "android.permission.SEND_SMS",
    USE_SIP: "android.permission.USE_SIP",
    UWB_RANGING: "android.permission.UWB_RANGING",
    WRITE_CALL_LOG: "android.permission.WRITE_CALL_LOG",
    WRITE_CONTACTS: "android.permission.WRITE_CONTACTS",
    WRITE_EXTERNAL_STORAGE: "android.permission.WRITE_EXTERNAL_STORAGE",
  },
} as const;

/**
 * Detects the current Android API level, falling back to 33 when unknown.
 */
export function androidApiLevel(): number {
  return typeof Platform.Version === "number" ? Platform.Version : 33;
}

/**
 * Detects the current iOS major version, falling back to 0 when unknown
 * (e.g. on non-iOS platforms where the check is irrelevant).
 */
function iosMajorVersion(): number {
  if (Platform.OS !== "ios") return 0;
  const raw = Platform.Version;
  const parsed =
    typeof raw === "number" ? raw : Number.parseInt(String(raw).split(".")[0] ?? "0", 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function bluetoothBundle(): string[] {
  if (Platform.OS === "ios") return [permissionsBase.BLUETOOTH];
  if (Platform.OS === "android") {
    return androidApiLevel() >= 31
      ? [permissionsBase.ANDROID.BLUETOOTH_SCAN, permissionsBase.BLUETOOTH]
      : [permissionsBase.LOCATION_WHEN_IN_USE];
  }
  return [];
}

function locationBackgroundBundle(): string[] {
  const hasOwnPermission = Platform.OS !== "ios" && androidApiLevel() >= 29;
  return hasOwnPermission
    ? [permissionsBase.LOCATION_WHEN_IN_USE, permissionsBase.LOCATION_ALWAYS]
    : [permissionsBase.LOCATION_WHEN_IN_USE];
}

function calendarsWriteOnlyBundle(): string[] {
  if (Platform.OS === "ios") {
    return iosMajorVersion() >= 17
      ? [permissionsBase.CALENDARS_WRITE_ONLY]
      : [permissionsBase.CALENDARS];
  }
  return Platform.OS === "android" ? [permissionsBase.CALENDARS_WRITE_ONLY] : [];
}

/**
 * Platform-aware permission preset bundles for flows that require multiple
 * underlying permissions (BLE pairing, foreground→background location,
 * calendar write-only on iOS 17+).
 */
const BUNDLES = {
  BLUETOOTH: bluetoothBundle(),
  LOCATION_BACKGROUND: locationBackgroundBundle(),
  CALENDARS_WRITE_ONLY: calendarsWriteOnlyBundle(),
} as const;

export const Permissions = {
  ...permissionsBase,
  BUNDLES,
} as const;
