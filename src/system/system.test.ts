import { readFileSync, readdirSync } from "node:fs";
import type * as realPackage from "react-native-permissions";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { AnyPermission, CheckedStatus } from "../types";
import type { NativePermissions } from "./load-package";

const { platform, linking, android, rationale, modules, installed, native } = vi.hoisted(() => {
  const installed: Record<string, unknown> = {};
  return {
    platform: { OS: "ios", Version: "18.0" as string | number },
    linking: { openSettings: vi.fn(async () => {}) },
    android: { check: vi.fn(), requestMultiple: vi.fn() },
    rationale: vi.fn(async (_name: string) => false),
    modules: { isMissing: false },
    installed,
    native: { current: null as unknown },
  };
});

vi.mock("react-native", () => ({
  Platform: platform,
  Linking: linking,
  PermissionsAndroid: android,
  TurboModuleRegistry: {
    get: (name: string) =>
      name === "PermissionsAndroid" && !modules.isMissing
        ? { shouldShowRequestPermissionRationale: rationale }
        : null,
  },
}));
vi.mock("./load-package", () => ({
  loadPackage: (name: string) => installed[name] ?? null,
  loadNativePermissions: () => native.current,
}));

import { podfileEntry } from "./native";
import { findSteps, openSystemSettings, openWiderAccess } from "./system";
import { forgetWarnings } from "./warn-once";

const answer = (status: string, extra: object = {}) =>
  vi.fn(async () => ({ status, canAskAgain: status !== "denied", ...extra }));
const legacyStub = () => vi.fn().mockRejectedValue(new Error("Use the new names"));

function installNative(statuses: Record<string, CheckedStatus>, answers = statuses) {
  const pick = (from: Record<string, CheckedStatus>, names: readonly string[]) =>
    Object.fromEntries(
      names.map((name) => [name, from[name.replace(/^.*\.permission\./, "")] ?? "denied"]),
    );
  const fake = {
    checkMultiple: vi.fn(async (names: readonly string[]) => pick(statuses, names)),
    requestMultiple: vi.fn(async (names: readonly string[]) => pick(answers, names)),
    checkNotifications: vi.fn(async () => ({ status: statuses.notifications ?? "denied" })),
    requestNotifications: vi.fn(async () => ({ status: answers.notifications ?? "denied" })),
    checkLocationAccuracy: vi.fn(async (): Promise<"full" | "reduced"> => "full"),
    openSettings: vi.fn(async () => {}),
    openPhotoPicker: vi.fn(async () => {}),
    openContactPicker: vi.fn(async () => {}),
  };
  native.current = fake satisfies NativePermissions;
  return fake;
}

function on(os: "ios" | "android" | "web", version: number) {
  platform.OS = os;
  platform.Version = os === "ios" ? `${version}.0` : version;
}

const checkAll = (permission: AnyPermission) =>
  Promise.all(findSteps(permission).map((step) => step.check()));
const requestAll = async (permission: AnyPermission) =>
  Promise.all(findSteps(permission).map(async (step) => (await step.request()).status));

let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  on("ios", 18);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  forgetWarnings();
  rationale.mockReset().mockResolvedValue(false);
  modules.isMissing = false;
  native.current = null;
  for (const name of Object.keys(installed)) delete installed[name];
});

describe("Expo modules", () => {
  it.each([
    ["undetermined", true, {}, "denied"],
    ["denied", true, {}, "denied"],
    ["denied", false, {}, "blocked"],
    ["undetermined", false, {}, "blocked"],
    ["granted", true, {}, "granted"],
    ["granted", true, { accessPrivileges: "limited" }, "limited"],
    ["granted", true, { accessPrivileges: "all" }, "granted"],
    ["limited", true, {}, "limited"],
    ["granted", true, { ios: { accuracy: "reduced" } }, "limited"],
    ["granted", true, { ios: { accuracy: "full" } }, "granted"],
    ["granted", true, { android: { accuracy: "coarse" } }, "limited"],
    ["granted", true, { android: { accuracy: "fine" } }, "granted"],
    ["nonsense", true, {}, "unavailable"],
  ])("read %s with canAskAgain %s and %j as %s", async (status, canAskAgain, extra, expected) => {
    const response = async () => ({ status, canAskAgain, ...extra });
    installed["expo-camera"] = {
      Camera: { getCameraPermissionsAsync: response, requestCameraPermissionsAsync: response },
    };

    expect(await checkAll("camera")).toEqual([expected]);
    expect(await requestAll("camera")).toEqual([expected]);
  });

  it("come before react-native-permissions", async () => {
    const rnp = installNative({ CAMERA: "blocked" });
    installed["expo-camera"] = {
      Camera: {
        getCameraPermissionsAsync: answer("granted"),
        requestCameraPermissionsAsync: answer("granted"),
      },
    };

    expect(await checkAll("camera")).toEqual(["granted"]);
    expect(rnp.checkMultiple).not.toHaveBeenCalled();
  });

  it("stand in for each other", async () => {
    installed["expo-image-picker"] = {
      getCameraPermissionsAsync: answer("granted"),
      requestCameraPermissionsAsync: answer("granted"),
      getMediaLibraryPermissionsAsync: answer("granted", { accessPrivileges: "limited" }),
      requestMediaLibraryPermissionsAsync: answer("granted"),
    };
    installed["expo-av"] = {
      Audio: {
        getPermissionsAsync: answer("undetermined"),
        requestPermissionsAsync: answer("granted"),
      },
    };
    expect(await checkAll("camera")).toEqual(["granted"]);
    expect(await checkAll("photos")).toEqual(["limited"]);
    expect(await checkAll("videos")).toEqual(["limited"]);
    expect(await checkAll("microphone")).toEqual(["denied"]);

    installed["expo-audio"] = {
      getRecordingPermissionsAsync: answer("granted"),
      requestRecordingPermissionsAsync: answer("granted"),
    };
    expect(await checkAll("microphone")).toEqual(["granted"]);
  });

  it("are used under their current names when the old ones only throw", async () => {
    installed["expo-calendar"] = {
      getCalendarPermissions: answer("granted"),
      requestCalendarPermissions: answer("granted"),
      getRemindersPermissions: answer("undetermined"),
      requestRemindersPermissions: answer("granted"),
      getCalendarPermissionsAsync: legacyStub(),
      requestCalendarPermissionsAsync: legacyStub(),
      getRemindersPermissionsAsync: legacyStub(),
      requestRemindersPermissionsAsync: legacyStub(),
    };

    expect(await checkAll("calendar")).toEqual(["granted"]);
    expect(await requestAll("calendar")).toEqual(["granted"]);
    expect(await checkAll("reminders")).toEqual(["denied"]);
    expect(await requestAll("reminders")).toEqual(["granted"]);
  });

  it("are used under their old names when there are no others", async () => {
    installed["expo-calendar"] = {
      getCalendarPermissionsAsync: answer("granted"),
      requestCalendarPermissionsAsync: answer("granted"),
    };

    expect(await checkAll("calendar")).toEqual(["granted"]);
  });

  it("are asked for write access only when the app needs nothing else", async () => {
    const photos = answer("granted");
    const calendar = answer("granted");
    installed["expo-media-library"] = {
      getPermissionsAsync: photos,
      requestPermissionsAsync: photos,
    };
    installed["expo-calendar"] = {
      getCalendarPermissions: calendar,
      requestCalendarPermissions: calendar,
    };

    await checkAll("photosAddOnly");
    await requestAll("photosAddOnly");
    await checkAll("photos");
    expect(photos.mock.calls).toEqual([[true], [true], []]);

    await checkAll("calendarWriteOnly");
    await requestAll("calendar");
    expect(calendar.mock.calls).toEqual([[true], []]);
  });

  it("cover every permission that Expo has a module for", async () => {
    const standard = () => ({
      getPermissionsAsync: answer("granted"),
      requestPermissionsAsync: answer("granted"),
    });
    installed["expo-location"] = {
      getForegroundPermissionsAsync: answer("granted"),
      requestForegroundPermissionsAsync: answer("granted"),
      getBackgroundPermissionsAsync: answer("undetermined"),
      requestBackgroundPermissionsAsync: answer("granted"),
    };
    installed["expo-notifications"] = standard();
    installed["expo-contacts"] = standard();
    installed["expo-media-library"] = standard();
    installed["expo-sensors"] = { Pedometer: standard() };
    installed["expo-tracking-transparency"] = {
      getTrackingPermissionsAsync: answer("granted"),
      requestTrackingPermissionsAsync: answer("granted"),
    };
    installed["expo-speech-recognition"] = {
      ExpoSpeechRecognitionModule: {
        getMicrophonePermissionsAsync: answer("granted"),
        requestMicrophonePermissionsAsync: answer("granted"),
        getSpeechRecognizerPermissionsAsync: answer("undetermined"),
        requestSpeechRecognizerPermissionsAsync: answer("granted"),
      },
    };

    for (const name of ["location", "notifications", "contacts", "motion", "tracking"] as const) {
      expect(await checkAll(name), name).toEqual(["granted"]);
      expect(await requestAll(name), name).toEqual(["granted"]);
    }
    expect(await checkAll("backgroundLocation")).toEqual(["granted", "denied"]);
    expect(await requestAll("backgroundLocation")).toEqual(["granted", "granted"]);
    expect(await checkAll("speechRecognition")).toEqual(["granted", "denied"]);
    expect(await requestAll("speechRecognition")).toEqual(["granted", "granted"]);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

it("describes react-native-permissions as it is", () => {
  expectTypeOf<typeof realPackage>().toExtend<NativePermissions>();
});

describe("react-native-permissions on iOS", () => {
  it("answers with the statuses of the system", async () => {
    const rnp = installNative({ CAMERA: "blocked", PHOTO_LIBRARY: "limited" });

    expect(await checkAll("camera")).toEqual(["blocked"]);
    expect(await requestAll("photos")).toEqual(["limited"]);
    expect(rnp.requestMultiple).toHaveBeenCalledWith(["ios.permission.PHOTO_LIBRARY"]);
  });

  it("asks for notifications through its own functions", async () => {
    const rnp = installNative({ notifications: "denied" }, { notifications: "granted" });

    expect(await checkAll("notifications")).toEqual(["denied"]);
    expect(await requestAll("notifications")).toEqual(["granted"]);
    expect(rnp.requestNotifications).toHaveBeenCalledWith(["alert", "badge", "sound"]);
  });

  it("reports an approximate location as limited", async () => {
    const rnp = installNative({ LOCATION_WHEN_IN_USE: "granted", CAMERA: "granted" });
    rnp.checkLocationAccuracy.mockResolvedValue("reduced");

    expect(await checkAll("location")).toEqual(["limited"]);
    expect(await requestAll("location")).toEqual(["limited"]);
    expect(await checkAll("camera")).toEqual(["granted"]);
  });

  it("counts a location of unknown accuracy as granted", async () => {
    const rnp = installNative({ LOCATION_WHEN_IN_USE: "granted" });
    rnp.checkLocationAccuracy.mockRejectedValue(new Error("LocationAccuracy is not set up"));

    expect(await checkAll("location")).toEqual(["granted"]);
  });

  it("asks for the accuracy only when there is access", async () => {
    const rnp = installNative({ LOCATION_WHEN_IN_USE: "denied" });

    expect(await checkAll("location")).toEqual(["denied"]);
    expect(rnp.checkLocationAccuracy).not.toHaveBeenCalled();
  });

  it("names the Podfile entry when a permission is unavailable", async () => {
    installNative({ PHOTO_LIBRARY_ADD_ONLY: "unavailable" });

    expect(await checkAll("photosAddOnly")).toEqual(["unavailable"]);
    await checkAll("photosAddOnly");

    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn.mock.calls[0]?.[0]).toMatch(
      /"photosAddOnly".*"PhotoLibraryAddOnly".*Podfile.*troubleshooting#/s,
    );
  });

  it("reads missing notifications in the Podfile as unavailable", async () => {
    const rnp = installNative({});
    const missing = Object.assign(new Error("Not set up"), {
      code: "notifications_handler_not_set_up",
    });
    rnp.checkNotifications.mockRejectedValue(missing);
    rnp.requestNotifications.mockRejectedValue(missing);

    expect(await checkAll("notifications")).toEqual(["unavailable"]);
    expect(await requestAll("notifications")).toEqual(["unavailable"]);
    expect(consoleWarn.mock.calls[0]?.[0]).toMatch(/"Notifications"/);
  });

  it("passes other errors on", async () => {
    const rnp = installNative({});
    rnp.checkNotifications.mockRejectedValue(new Error("Broken"));

    await expect(checkAll("notifications")).rejects.toThrow("Broken");
  });
});

describe("the entries of the Podfile", () => {
  it("are those that react-native-permissions has a handler for", () => {
    const root = "node_modules/react-native-permissions";
    const handlers = readdirSync(`${root}/ios`);
    const source = readFileSync(`${root}/dist/commonjs/permissions.ios.js`, "utf8");
    const names = source.match(/ios\.permission\.\w+/g) ?? [];

    expect(names.length).toBeGreaterThan(10);
    for (const name of [...names, "notifications"]) {
      expect(handlers, name).toContain(podfileEntry(name));
    }
  });
});

describe("react-native-permissions on Android", () => {
  beforeEach(() => on("android", 36));

  it("needs every permission of a group", async () => {
    const statuses: Record<string, CheckedStatus> = { BLUETOOTH_SCAN: "granted" };
    installNative(statuses);
    expect(await checkAll("bluetooth")).toEqual(["denied"]);

    statuses.BLUETOOTH_CONNECT = "granted";
    expect(await checkAll("bluetooth")).toEqual(["granted"]);
  });

  it("asks for a group in one dialog", async () => {
    const rnp = installNative({}, { READ_CONTACTS: "granted", WRITE_CONTACTS: "blocked" });

    expect(await requestAll("contacts")).toEqual(["granted"]);
    expect(rnp.requestMultiple.mock.calls).toEqual([
      [["android.permission.READ_CONTACTS", "android.permission.WRITE_CONTACTS"]],
    ]);
  });

  it("reports selected photos and an approximate location as limited", async () => {
    installNative({
      READ_MEDIA_VISUAL_USER_SELECTED: "granted",
      ACCESS_COARSE_LOCATION: "granted",
    });

    expect(await checkAll("photos")).toEqual(["limited"]);
    expect(await checkAll("videos")).toEqual(["limited"]);
    expect(await checkAll("location")).toEqual(["limited"]);
  });

  it("does not mistake access to all photos for a selection of videos", async () => {
    installNative({ READ_MEDIA_IMAGES: "granted", READ_MEDIA_VISUAL_USER_SELECTED: "granted" });

    expect(await checkAll("photos")).toEqual(["granted"]);
    expect(await checkAll("videos")).toEqual(["denied"]);
  });

  it("does not make that mistake after a request, either", async () => {
    const statuses = {
      READ_MEDIA_IMAGES: "granted",
      READ_MEDIA_VISUAL_USER_SELECTED: "granted",
    } as const;
    installNative(statuses, { ...statuses, READ_MEDIA_VIDEO: "blocked" });
    expect(await requestAll("videos")).toEqual(["blocked"]);

    installNative({}, { READ_MEDIA_VISUAL_USER_SELECTED: "granted" });
    expect(await requestAll("videos")).toEqual(["limited"]);
  });

  it("reports the worst answer", async () => {
    installNative({}, { BLUETOOTH_SCAN: "denied", BLUETOOTH_CONNECT: "blocked" });

    expect(await requestAll("bluetooth")).toEqual(["blocked"]);
  });

  it("is not asked for what the platform settles", async () => {
    const rnp = installNative({});

    expect(await checkAll("tracking")).toEqual(["granted"]);
    expect(await requestAll("tracking")).toEqual(["granted"]);
    expect(await checkAll("reminders")).toEqual(["unavailable"]);
    expect(await checkAll("photosAddOnly")).toEqual(["granted"]);
    expect(rnp.checkMultiple).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("does not speak of the Podfile", async () => {
    installNative({ READ_SMS: "unavailable" });

    expect(await checkAll("android.permission.READ_SMS")).toEqual(["unavailable"]);
    expect(consoleWarn).not.toHaveBeenCalled();
  });
});

describe("saving photos on Android with expo-media-library", () => {
  beforeEach(() => {
    installed["expo-media-library"] = {
      getPermissionsAsync: answer("undetermined"),
      requestPermissionsAsync: answer("granted"),
    };
  });

  it("follows the module up to Android 12, because its functions insist on the permission", async () => {
    on("android", 32);
    expect(await checkAll("photosAddOnly")).toEqual(["denied"]);
  });

  it("needs no permission from Android 13 on", async () => {
    on("android", 33);
    expect(await checkAll("photosAddOnly")).toEqual(["granted"]);
  });
});

describe("Android without a permission package", () => {
  beforeEach(() => {
    on("android", 36);
    android.check.mockResolvedValue(false);
  });

  it("is asked directly", async () => {
    android.requestMultiple.mockResolvedValue({ "android.permission.CAMERA": "never_ask_again" });

    expect(await checkAll("camera")).toEqual(["denied"]);
    expect(await requestAll("camera")).toEqual(["blocked"]);

    android.check.mockResolvedValue(true);
    expect(await checkAll("camera")).toEqual(["granted"]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each([
    ["granted", "granted"],
    ["denied", "denied"],
    ["never_ask_again", "blocked"],
  ])("reads the answer %s as %s", async (result, expected) => {
    android.requestMultiple.mockResolvedValue({ "android.permission.READ_SMS": result });
    expect(await requestAll("android.permission.READ_SMS")).toEqual([expected]);
  });

  it.each([
    ["granted", "blocked"],
    ["denied", "limited"],
  ])("compares videos with the access to all photos: %s", async (photos, expected) => {
    android.requestMultiple.mockResolvedValue({
      "android.permission.READ_MEDIA_VIDEO": "never_ask_again",
      "android.permission.READ_MEDIA_VISUAL_USER_SELECTED": "granted",
    });
    android.check.mockImplementation(
      async (name) => name === "android.permission.READ_MEDIA_IMAGES" && photos === "granted",
    );
    expect(await requestAll("videos")).toEqual([expected]);
  });

  it("asks for notifications from Android 13 on", async () => {
    android.requestMultiple.mockResolvedValue({
      "android.permission.POST_NOTIFICATIONS": "granted",
    });
    expect(await checkAll("notifications")).toEqual(["denied"]);
    expect(await requestAll("notifications")).toEqual(["granted"]);

    on("android", 32);
    expect(await checkAll("notifications")).toEqual(["granted"]);
    expect(await requestAll("notifications")).toEqual(["granted"]);
  });
});

describe("without any package", () => {
  it("names the packages to install, once", async () => {
    expect(await checkAll("camera")).toEqual(["unavailable"]);
    expect(await requestAll("camera")).toEqual(["unavailable"]);

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0]?.[0]).toMatch(
      /"camera".*expo-camera, expo-image-picker, or react-native-permissions.*troubleshooting#/s,
    );
  });

  it.each([
    ["test", true],
    ["development", false],
  ])("points to the mock only in a test: %s", async (environment, isExpected) => {
    vi.stubEnv("NODE_ENV", environment);
    await checkAll("camera");
    vi.unstubAllEnvs();
    const message = String(consoleError.mock.calls[0]?.[0]);
    expect(message.includes("In a test, call mockPermissions()")).toBe(isExpected);
  });

  it("does not suggest react-native-permissions on the web", async () => {
    on("web", 0);
    expect(await checkAll("notifications")).toEqual(["unavailable"]);
    expect(consoleError.mock.calls[0]?.[0]).toMatch("Install expo-notifications, and");
    consoleError.mockClear();
    expect(await checkAll("camera")).toEqual(["unavailable"]);
    expect(consoleError.mock.calls[0]?.[0]).not.toMatch("react-native-permissions,");
    expect(consoleError.mock.calls[0]?.[0]).toMatch("expo-camera or expo-image-picker");
  });

  it("knows native names on the web, where they are unavailable", async () => {
    on("web", 0);
    for (const name of ["android.permission.READ_SMS", "ios.permission.FACE_ID"] as const) {
      expect(await checkAll(name)).toEqual(["unavailable"]);
    }
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("lists the known names when the name is not one of them", async () => {
    expect(await Reflect.apply(checkAll, undefined, ["camra"])).toEqual(["unavailable"]);
    expect(consoleError.mock.calls[0]?.[0]).toMatch(/"camra".*camera, microphone, photos/s);
  });
});

describe("permissions of the app", () => {
  it("are checked and requested through their own functions", async () => {
    const health = {
      name: "health",
      check: vi.fn(async (): Promise<CheckedStatus> => "denied"),
      request: vi.fn(async (): Promise<CheckedStatus> => "limited"),
    };

    expect(await checkAll(health)).toEqual(["denied"]);
    expect(await requestAll(health)).toEqual(["limited"]);
    expect(health.check.mock.contexts).toEqual([health]);
  });

  it("can come from an Expo module", async () => {
    const expoModule = {
      getPermissionsAsync: answer("undetermined"),
      requestPermissionsAsync: answer("denied"),
    };
    const brightness = { name: "brightness", expoModule };

    expect(await checkAll(brightness)).toEqual(["denied"]);
    expect(await requestAll(brightness)).toEqual(["blocked"]);
    expect(expoModule.getPermissionsAsync.mock.contexts).toEqual([expoModule]);
  });

  it("do not mix with a known permission of the same name", () => {
    const check = async (): Promise<CheckedStatus> => "denied";
    const [own] = findSteps({ name: "camera", check, request: check });
    const [known] = findSteps("camera");

    expect(own?.id).not.toBe(known?.id);
  });
});

describe("the proof that a dialog appeared", () => {
  const own = {
    name: "health",
    check: async (): Promise<CheckedStatus> => "blocked",
    request: async (): Promise<CheckedStatus> => "blocked",
  };
  const expoModule = {
    getPermissionsAsync: answer("denied"),
    requestPermissionsAsync: answer("denied"),
  };

  it.each([
    ["ios", "camera", ["status"]],
    ["ios", "backgroundLocation", ["status", "absence"]],
    ["web", "camera", ["status"]],
    ["android", "camera", ["time"]],
    ["android", "backgroundLocation", ["time", "time"]],
    ["android", own, ["status"]],
    ["android", { name: "brightness", expoModule }, ["time"]],
  ] as const)("on %s for %j is %j", (os, permission, expected) => {
    on(os, 36);
    installNative({});
    expect(findSteps(permission).map((step) => step.dialogProof)).toEqual(expected);
  });
});

describe("an answer of Android", () => {
  const refusedOnce = (...names: string[]) =>
    rationale.mockImplementation(async (name) => names.includes(name));
  const request = async (permission: AnyPermission) => {
    const steps = findSteps(permission);
    return steps[steps.length - 1]?.request();
  };

  beforeEach(() => on("android", 36));

  it.each([
    ["denied", false, { wasRefused: false, sawDialog: true }],
    ["denied", true, { wasRefused: true, sawDialog: true }],
    ["blocked", true, { wasRefused: true, sawDialog: true }],
    ["blocked", false, { wasRefused: false }],
    ["granted", true, { wasRefused: true, sawDialog: true }],
    ["granted", false, { wasRefused: false }],
  ] as const)(
    "that is %s, with a refusal before (%s), proves %j",
    async (status, isRefused, proof) => {
      installNative({}, { CAMERA: status });
      if (isRefused) refusedOnce("android.permission.CAMERA");
      expect(await request("camera")).toEqual({ status, ...proof });

      installed["expo-camera"] = {
        Camera: {
          getCameraPermissionsAsync: answer("denied"),
          requestCameraPermissionsAsync: answer(status === "granted" ? "granted" : "denied", {
            canAskAgain: status !== "blocked",
          }),
        },
      };
      expect(await request("camera")).toEqual({ status, ...proof });
    },
  );

  it("is judged by what Android remembered before the request", async () => {
    const rnp = installNative({});
    refusedOnce("android.permission.CAMERA");
    rnp.requestMultiple.mockImplementation(async () => {
      refusedOnce();
      return { "android.permission.CAMERA": "blocked" };
    });
    expect(await request("camera")).toMatchObject({ wasRefused: true });
  });

  it("counts a refusal of one permission of a group", async () => {
    installNative({}, { BLUETOOTH_SCAN: "blocked", BLUETOOTH_CONNECT: "blocked" });
    refusedOnce("android.permission.BLUETOOTH_CONNECT");
    expect(await request("bluetooth")).toMatchObject({ wasRefused: true });
  });

  it("covers notifications from Android 13 on", async () => {
    installNative({}, { notifications: "blocked" });
    refusedOnce("android.permission.POST_NOTIFICATIONS");
    expect(await request("notifications")).toMatchObject({ wasRefused: true });

    on("android", 32);
    expect(await request("notifications")).toEqual({ status: "blocked" });
  });

  it.each(["backgroundLocation", "android.permission.ACCESS_BACKGROUND_LOCATION"] as const)(
    "proves nothing for %s, where Android claims a refusal from the start",
    async (name) => {
      installNative({}, { ACCESS_BACKGROUND_LOCATION: "denied" });
      refusedOnce("android.permission.ACCESS_BACKGROUND_LOCATION");
      expect(await request(name)).toEqual({ status: "denied" });
    },
  );

  it("proves nothing for an Expo module of the app, which may open no dialog", async () => {
    const expoModule = {
      getPermissionsAsync: answer("denied"),
      requestPermissionsAsync: answer("denied", { canAskAgain: true }),
    };
    expect(await request({ name: "brightness", expoModule })).toEqual({ status: "denied" });
  });

  it.each(["is missing", "fails"])("is taken as it is when the module %s", async (problem) => {
    installNative({}, { CAMERA: "blocked" });
    modules.isMissing = problem === "is missing";
    rationale.mockRejectedValue(new Error("There is no activity"));
    expect(await request("camera")).toEqual({ status: "blocked" });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("is not compared with a memory on iOS", async () => {
    on("ios", 18);
    installNative({}, { CAMERA: "denied" });
    expect(await request("camera")).toEqual({ status: "denied" });
    expect(rationale).not.toHaveBeenCalled();
  });
});

describe("a request that may take long", () => {
  const own = {
    name: "health",
    check: async (): Promise<CheckedStatus> => "denied",
    request: async (): Promise<CheckedStatus> => "granted",
  };

  it.each([
    ["ios", "camera", false],
    ["android", "camera", false],
    ["web", "camera", true],
    ["ios", own, true],
  ] as const)("on %s for %j: %s", (os, permission, expected) => {
    on(os, 36);
    const camera = {
      getCameraPermissionsAsync: answer("denied"),
      requestCameraPermissionsAsync: answer("denied"),
    };
    installed["expo-camera"] = { Camera: camera };
    expect(findSteps(permission).map((step) => step.mayTakeLong)).toEqual([expected]);
  });
});

describe("the names in the manifest of Android", () => {
  it.each([
    ["camera", 36, ["android.permission.CAMERA"]],
    ["photos", 36, ["android.permission.READ_MEDIA_IMAGES"]],
    ["notifications", 36, ["android.permission.POST_NOTIFICATIONS"]],
    ["notifications", 32, []],
    ["tracking", 36, []],
  ] as const)("for %s on API level %i are %j", (name, version, expected) => {
    on("android", version);
    expect(findSteps(name).map((step) => step.manifestNames)).toEqual([expected]);
  });

  it("are empty on iOS", () => {
    expect(findSteps("camera").map((step) => step.manifestNames)).toEqual([[]]);
  });
});

describe("openSystemSettings", () => {
  it("opens the notification settings where react-native-permissions can", async () => {
    const rnp = installNative({});
    await openSystemSettings(["notifications"]);
    expect(rnp.openSettings).toHaveBeenCalledWith("notifications");
    expect(linking.openSettings).not.toHaveBeenCalled();
  });

  it.each([[["camera"]], [["camera", "notifications"]], [[]]])(
    "opens the page of the app for %j",
    async (names) => {
      const rnp = installNative({});
      await openSystemSettings(names);
      expect(linking.openSettings).toHaveBeenCalledTimes(1);
      expect(rnp.openSettings).not.toHaveBeenCalled();
    },
  );

  it("opens the page of the app for notifications without react-native-permissions", async () => {
    await openSystemSettings(["notifications"]);
    expect(linking.openSettings).toHaveBeenCalledTimes(1);
  });
});

describe("openWiderAccess", () => {
  it("opens the pickers of Expo", async () => {
    const Contact = {
      presentAccessPicker: vi.fn(async function (this: unknown) {
        expect(this).toBe(Contact);
      }),
    };
    const presentPermissionsPicker = vi.fn(async () => {});
    installed["expo-contacts"] = { Contact, presentAccessPickerAsync: legacyStub() };
    installed["expo-media-library"] = {
      presentPermissionsPicker,
      presentPermissionsPickerAsync: legacyStub(),
    };

    expect(await openWiderAccess("contacts")).toBe(true);
    expect(await openWiderAccess("photos")).toBe(true);
    expect(await openWiderAccess("videos")).toBe(true);
    expect(Contact.presentAccessPicker).toHaveBeenCalledTimes(1);
    expect(presentPermissionsPicker).toHaveBeenCalledTimes(2);
  });

  it("opens the pickers of older Expo modules", async () => {
    const presentAccessPickerAsync = vi.fn(async () => []);
    installed["expo-contacts"] = { presentAccessPickerAsync };

    expect(await openWiderAccess("contacts")).toBe(true);
    expect(presentAccessPickerAsync).toHaveBeenCalledTimes(1);
  });

  it("opens the pickers of react-native-permissions on iOS", async () => {
    const rnp = installNative({});

    expect(await openWiderAccess("photos")).toBe(true);
    expect(await openWiderAccess("contacts")).toBe(true);
    expect(rnp.openPhotoPicker).toHaveBeenCalledTimes(1);
    expect(rnp.openContactPicker).toHaveBeenCalledTimes(1);
  });

  it.each([
    [2_000, true],
    [100, false],
  ])(
    "knows on Android from an answer after %i ms if a dialog was open: %s",
    async (ms, isOpened) => {
      on("android", 36);
      const takeTime = async () => {
        vi.spyOn(Date, "now").mockReturnValue(Date.now() + ms);
        return {};
      };
      const rnp = installNative({});
      rnp.requestMultiple.mockImplementation(takeTime);
      expect(await openWiderAccess("photos")).toBe(isOpened);
      expect(await openWiderAccess("location")).toBe(isOpened);
      expect(rnp.openPhotoPicker).not.toHaveBeenCalled();
      expect(rnp.requestMultiple.mock.calls).toEqual([
        [
          [
            "android.permission.READ_MEDIA_IMAGES",
            "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
          ],
        ],
        [["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION"]],
      ]);

      const presentPermissionsPicker = vi.fn(takeTime);
      installed["expo-media-library"] = { presentPermissionsPicker };
      expect(await openWiderAccess("photos")).toBe(isOpened);
      expect(presentPermissionsPicker).toHaveBeenCalledTimes(1);
    },
  );

  it("knows of a dialog of Android, however fast the answer, when Android remembers a refusal", async () => {
    on("android", 36);
    installNative({}, { ACCESS_COARSE_LOCATION: "granted" });
    rationale.mockResolvedValue(true);
    expect(await openWiderAccess("location")).toBe(true);
    expect(await openWiderAccess("photos")).toBe(true);
    expect(new Set(rationale.mock.calls.flat())).toEqual(
      new Set(["android.permission.ACCESS_FINE_LOCATION", "android.permission.READ_MEDIA_IMAGES"]),
    );
  });

  it("asks Android again through Expo when there is no picker function", async () => {
    on("android", 36);
    const requestForegroundPermissionsAsync = answer("granted");
    installed["expo-location"] = {
      getForegroundPermissionsAsync: answer("granted"),
      requestForegroundPermissionsAsync,
    };

    await openWiderAccess("location");
    expect(requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("knows when only Settings can give more", async () => {
    installNative({});
    expect(await openWiderAccess("camera")).toBe(false);
    expect(await openWiderAccess("location")).toBe(false);

    on("android", 36);
    expect(await openWiderAccess("contacts")).toBe(false);
  });

  it("does not ask iOS again when there is no picker function", async () => {
    const requestMediaLibraryPermissionsAsync = answer("granted");
    installed["expo-image-picker"] = {
      getMediaLibraryPermissionsAsync: answer("granted"),
      requestMediaLibraryPermissionsAsync,
    };
    expect(await openWiderAccess("photos")).toBe(false);
    expect(requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe("warnings", () => {
  it("stay out of production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await checkAll("camera");
    vi.unstubAllEnvs();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
