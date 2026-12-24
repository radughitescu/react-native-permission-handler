import { describe, expect, it } from "vitest";
import { defaultTexts, soundsLikeSystemButton } from "./prompt-texts";

const blocked = (names: string[], os = "ios") => defaultTexts("blockedPrompt", names, os);

describe("the default texts of the blocked prompt", () => {
  it("name the switch as the settings of iOS do", () => {
    expect(blocked(["camera"])).toEqual({
      title: "Camera access is off",
      message: "To use this feature, turn on Camera in Settings.",
      confirmLabel: "Open Settings",
      dismissLabel: "Not Now",
    });
    expect(blocked(["calendar"])).toMatchObject({
      title: "Calendar access is off",
      message: "To use this feature, turn on Calendars in Settings.",
    });
  });

  it("name the way through the settings of Android", () => {
    expect(blocked(["bluetooth"], "android")).toMatchObject({
      title: "Bluetooth access is off",
      message: "To use this feature, tap Permissions in Settings and allow Nearby devices.",
    });
  });

  it("speak of notifications in both settings alike", () => {
    for (const os of ["ios", "android"]) {
      expect(blocked(["notifications"], os)).toMatchObject({
        title: "Notifications are off",
        message: "To use this feature, turn on Notifications in Settings.",
      });
    }
  });

  it("list several permissions", () => {
    expect(blocked(["camera", "microphone"])).toMatchObject({
      title: "Camera and microphone access is off",
      message: "To use this feature, turn on Camera and Microphone in Settings.",
    });
    expect(blocked(["location", "camera", "notifications"], "android")).toMatchObject({
      title: "Location, camera, and notification access is off",
      message:
        "To use this feature, tap Permissions in Settings and allow Location, Camera, and Notifications.",
    });
  });

  it("name a switch once when two permissions share it", () => {
    expect(blocked(["photos", "videos"])).toMatchObject({
      title: "Photo access is off",
      message: "To use this feature, turn on Photos in Settings.",
    });
  });

  it("say which choice background location needs", () => {
    expect(blocked(["backgroundLocation"], "ios")).toMatchObject({
      title: "Background location access is off",
      message: 'To use this feature, set Location to "Always" in Settings.',
    });
    expect(blocked(["location", "backgroundLocation"], "android")).toMatchObject({
      title: "Background location access is off",
      message:
        'To use this feature, tap Permissions in Settings and set Location to "Allow all the time".',
    });
  });

  it("combine background location with other permissions", () => {
    expect(blocked(["camera", "backgroundLocation"], "ios")).toMatchObject({
      title: "Camera and background location access is off",
      message: 'To use this feature, turn on Camera and set Location to "Always" in Settings.',
    });
    expect(blocked(["camera", "backgroundLocation"], "android").message).toBe(
      'To use this feature, tap Permissions in Settings, allow Camera, and set Location to "Allow all the time".',
    );
  });

  it("stay general for permissions without a known switch", () => {
    const general = {
      title: "Access is off",
      message: "To use this feature, turn on access in Settings.",
    };
    expect(blocked(["android.permission.READ_SMS"], "android")).toMatchObject(general);
    expect(blocked(["camera", "healthKit"])).toMatchObject(general);
    expect(blocked(["constructor"])).toMatchObject(general);
  });
});

describe("the default texts of the pre-prompt", () => {
  it("use a button title that Apple recommends", () => {
    expect(defaultTexts("prePrompt", ["camera"], "ios")).toEqual({
      title: "",
      message: "",
      confirmLabel: "Continue",
      dismissLabel: "Not Now",
    });
  });
});

describe("soundsLikeSystemButton", () => {
  it.each(["Allow", "allow camera", "OK", "Ok!", "Yes, please", "Grant access", "Accept"])(
    "is true for %j",
    (label) => {
      expect(soundsLikeSystemButton(label)).toBe(true);
    },
  );

  it.each(["Continue", "Next", "Okinawa", "Weiter", "Not Now", "Scan a code"])(
    "is false for %j",
    (label) => {
      expect(soundsLikeSystemButton(label)).toBe(false);
    },
  );
});
