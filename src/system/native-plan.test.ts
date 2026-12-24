import { describe, expect, it } from "vitest";
import type { KnownPermission } from "../types";
import { nativePlan, stepsOf } from "./native-plan";

function asked(name: string, os: string, version: number): string[] | string | null {
  const plan = nativePlan(name, os, version);
  if (plan === null || typeof plan === "string") return plan;
  return plan.ask.map((native) => native.replace(/^.*\.permission\./, ""));
}

describe("stepsOf", () => {
  it("asks for location before background location", () => {
    expect(stepsOf("backgroundLocation")).toEqual(["location", "backgroundLocation"]);
  });

  it("asks for the microphone before speech recognition", () => {
    expect(stepsOf("speechRecognition")).toEqual(["microphone", "speechRecognition"]);
  });

  it.each(["camera", "android.permission.READ_SMS", "constructor"])("asks once for %s", (name) => {
    expect(stepsOf(name)).toEqual([name]);
  });
});

describe("on iOS", () => {
  it.each<[KnownPermission, string]>([
    ["camera", "CAMERA"],
    ["microphone", "MICROPHONE"],
    ["photos", "PHOTO_LIBRARY"],
    ["photosAddOnly", "PHOTO_LIBRARY_ADD_ONLY"],
    ["videos", "PHOTO_LIBRARY"],
    ["contacts", "CONTACTS"],
    ["calendar", "CALENDARS"],
    ["calendarWriteOnly", "CALENDARS_WRITE_ONLY"],
    ["reminders", "REMINDERS"],
    ["location", "LOCATION_WHEN_IN_USE"],
    ["backgroundLocation", "LOCATION_ALWAYS"],
    ["notifications", "notifications"],
    ["bluetooth", "BLUETOOTH"],
    ["motion", "MOTION"],
    ["speechRecognition", "SPEECH_RECOGNITION"],
    ["tracking", "APP_TRACKING_TRANSPARENCY"],
  ])("asks for %s with %s", (name, expected) => {
    expect(asked(name, "ios", 18)).toEqual([expected]);
  });

  it("uses names that react-native-permissions understands", () => {
    expect(nativePlan("camera", "ios", 18)).toEqual({
      ask: ["ios.permission.CAMERA"],
      needed: ["ios.permission.CAMERA"],
    });
  });

  it("asks for the whole calendar before iOS 17, which has no write-only access", () => {
    expect(asked("calendarWriteOnly", "ios", 16)).toEqual(["CALENDARS"]);
  });
});

describe("on Android", () => {
  it.each<[KnownPermission, string[] | string]>([
    ["camera", ["CAMERA"]],
    ["microphone", ["RECORD_AUDIO"]],
    ["photos", ["READ_MEDIA_IMAGES", "READ_MEDIA_VISUAL_USER_SELECTED"]],
    ["photosAddOnly", "granted"],
    ["videos", ["READ_MEDIA_VIDEO", "READ_MEDIA_VISUAL_USER_SELECTED"]],
    ["contacts", ["READ_CONTACTS", "WRITE_CONTACTS"]],
    ["calendar", ["READ_CALENDAR", "WRITE_CALENDAR"]],
    ["calendarWriteOnly", ["WRITE_CALENDAR"]],
    ["reminders", "unavailable"],
    ["location", ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]],
    ["backgroundLocation", ["ACCESS_BACKGROUND_LOCATION"]],
    ["notifications", ["notifications"]],
    ["bluetooth", ["BLUETOOTH_SCAN", "BLUETOOTH_CONNECT"]],
    ["motion", ["ACTIVITY_RECOGNITION"]],
    ["speechRecognition", "granted"],
    ["tracking", "granted"],
  ])("asks for %s with %j", (name, expected) => {
    expect(asked(name, "android", 36)).toEqual(expected);
  });

  it("counts selected photos and an approximate location as partial access", () => {
    expect(nativePlan("photos", "android", 34)).toEqual({
      ask: [
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
      ],
      needed: ["android.permission.READ_MEDIA_IMAGES"],
      partial: "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
      partialUnless: "android.permission.READ_MEDIA_VIDEO",
    });
    expect(nativePlan("videos", "android", 34)).toMatchObject({
      needed: ["android.permission.READ_MEDIA_VIDEO"],
      partialUnless: "android.permission.READ_MEDIA_IMAGES",
    });
    expect(nativePlan("location", "android", 31)).toMatchObject({
      partial: "android.permission.ACCESS_COARSE_LOCATION",
    });
  });

  it("does not need write access for contacts and calendars that the app only reads", () => {
    expect(nativePlan("contacts", "android", 36)).toMatchObject({
      needed: ["android.permission.READ_CONTACTS"],
    });
    expect(nativePlan("calendar", "android", 36)).toMatchObject({
      needed: ["android.permission.READ_CALENDAR"],
    });
  });

  it("needs both permissions for Bluetooth", () => {
    expect(nativePlan("bluetooth", "android", 31)).toMatchObject({
      needed: ["android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"],
    });
  });

  it.each<[KnownPermission, number, string[] | string]>([
    ["photos", 33, ["READ_MEDIA_IMAGES"]],
    ["photos", 32, ["READ_EXTERNAL_STORAGE"]],
    ["videos", 33, ["READ_MEDIA_VIDEO"]],
    ["videos", 32, ["READ_EXTERNAL_STORAGE"]],
    ["photosAddOnly", 29, "granted"],
    ["photosAddOnly", 28, ["WRITE_EXTERNAL_STORAGE"]],
    ["bluetooth", 30, ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]],
    ["backgroundLocation", 29, ["ACCESS_BACKGROUND_LOCATION"]],
    ["backgroundLocation", 28, "granted"],
    ["motion", 29, ["ACTIVITY_RECOGNITION"]],
    ["motion", 28, "granted"],
  ])("knows what %s takes on API level %i", (name, version, expected) => {
    expect(asked(name, "android", version)).toEqual(expected);
  });

  it("does not take an approximate location for Bluetooth on older versions", () => {
    expect(nativePlan("bluetooth", "android", 30)).toEqual({
      ask: ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION"],
      needed: ["android.permission.ACCESS_FINE_LOCATION"],
    });
  });
});

describe("native names", () => {
  it.each(["android.permission.READ_SMS", "com.android.voicemail.permission.ADD_VOICEMAIL"])(
    "passes %s on as it is on Android",
    (name) => {
      expect(nativePlan(name, "android", 36)).toEqual({ ask: [name], needed: [name] });
    },
  );

  it("passes iOS names on as they are on iOS", () => {
    expect(nativePlan("ios.permission.SIRI", "ios", 18)).toEqual({
      ask: ["ios.permission.SIRI"],
      needed: ["ios.permission.SIRI"],
    });
  });

  it("are unavailable on the other platform", () => {
    expect(nativePlan("ios.permission.SIRI", "android", 36)).toBe("unavailable");
    expect(nativePlan("android.permission.READ_SMS", "ios", 18)).toBe("unavailable");
  });
});

it.each(["camra", "constructor", ""])("has no plan for %j", (name) => {
  expect(nativePlan(name, "ios", 18)).toBeNull();
  expect(nativePlan(name, "android", 36)).toBeNull();
});

it("has no plan for other platforms", () => {
  expect(nativePlan("camera", "web", 0)).toBeNull();
});
