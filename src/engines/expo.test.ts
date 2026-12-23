import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpoPermissionModule } from "./expo";

vi.mock("react-native", () => ({
  Linking: {
    openSettings: vi.fn().mockResolvedValue(undefined),
    openURL: vi.fn().mockResolvedValue(undefined),
  },
  Platform: { OS: "ios" },
}));

const installed: Record<string, unknown> = {};
const loadExpoModule = vi.fn((name: string) => installed[name] ?? null);
vi.mock("./expo-modules", () => ({ loadExpoModule: (name: string) => loadExpoModule(name) }));

import { Linking } from "react-native";
import { Permissions, createExpoEngine } from "./expo";

function createMockModule(overrides?: Partial<ExpoPermissionModule>): ExpoPermissionModule {
  return {
    getPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
    requestPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
    ...overrides,
  };
}

describe("createExpoEngine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("status mapping", () => {
    it("maps 'granted' to 'granted'", async () => {
      const camera = createMockModule({
        getPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
      });
      const engine = createExpoEngine({ permissions: { camera } });

      expect(await engine.check("camera")).toBe("granted");
    });

    it("maps 'undetermined' to 'denied'", async () => {
      const camera = createMockModule({
        getPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "undetermined", canAskAgain: true }),
      });
      const engine = createExpoEngine({ permissions: { camera } });

      expect(await engine.check("camera")).toBe("denied");
    });

    it("maps 'denied' + canAskAgain:true to 'denied'", async () => {
      const camera = createMockModule({
        getPermissionsAsync: vi.fn().mockResolvedValue({ status: "denied", canAskAgain: true }),
      });
      const engine = createExpoEngine({ permissions: { camera } });

      expect(await engine.check("camera")).toBe("denied");
    });

    it("maps 'denied' + canAskAgain:false to 'blocked'", async () => {
      const camera = createMockModule({
        getPermissionsAsync: vi.fn().mockResolvedValue({ status: "denied", canAskAgain: false }),
      });
      const engine = createExpoEngine({ permissions: { camera } });

      expect(await engine.check("camera")).toBe("blocked");
    });

    it("maps unknown status to 'unavailable'", async () => {
      const camera = createMockModule({
        getPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "something_else", canAskAgain: true }),
      });
      const engine = createExpoEngine({ permissions: { camera } });

      expect(await engine.check("camera")).toBe("unavailable");
    });
  });

  describe("check", () => {
    it("calls getPermissionsAsync on the correct module", async () => {
      const camera = createMockModule();
      const location = createMockModule();
      const engine = createExpoEngine({ permissions: { camera, location } });

      await engine.check("camera");

      expect(camera.getPermissionsAsync).toHaveBeenCalled();
      expect(location.getPermissionsAsync).not.toHaveBeenCalled();
    });

    it("returns 'unavailable' for unknown permissions", async () => {
      const engine = createExpoEngine({ permissions: {} });

      expect(await engine.check("unknown")).toBe("unavailable");
    });
  });

  describe("request", () => {
    it("calls requestPermissionsAsync on the correct module", async () => {
      const camera = createMockModule();
      const engine = createExpoEngine({ permissions: { camera } });

      await engine.request("camera");

      expect(camera.requestPermissionsAsync).toHaveBeenCalled();
    });

    it("returns 'unavailable' for unknown permissions", async () => {
      const engine = createExpoEngine({ permissions: {} });

      expect(await engine.request("unknown")).toBe("unavailable");
    });
  });

  describe("openSettings", () => {
    it("calls Linking.openSettings() when no permission is passed", async () => {
      const engine = createExpoEngine({ permissions: {} });

      await engine.openSettings();

      expect(Linking.openSettings).toHaveBeenCalled();
      expect(Linking.openURL).not.toHaveBeenCalled();
    });

    it("opens the app's own settings page for every permission", async () => {
      const engine = createExpoEngine({ permissions: {} });

      for (const permission of ["camera", "locationForeground", "notifications"]) {
        await engine.openSettings(permission);
      }

      expect(Linking.openSettings).toHaveBeenCalledTimes(3);
      expect(Linking.openURL).not.toHaveBeenCalled();
    });
  });

  describe("zero-config (auto-discovery)", () => {
    it("creates engine with no arguments", () => {
      const engine = createExpoEngine();
      expect(engine.check).toBeDefined();
      expect(engine.request).toBeDefined();
      expect(engine.openSettings).toBeDefined();
    });

    it("getLastLocationAccuracy is null before any location call", () => {
      const engine = createExpoEngine({ permissions: {} });
      expect(engine.getLastLocationAccuracy()).toBeNull();
    });

    it("captures iOS location accuracy from expo-location response (full)", async () => {
      const locationModule = {
        get: vi.fn().mockResolvedValue({
          status: "granted",
          canAskAgain: true,
          ios: { accuracy: "full" },
        }),
        request: vi.fn().mockResolvedValue({
          status: "granted",
          canAskAgain: true,
          ios: { accuracy: "full" },
        }),
      };
      const engine = createExpoEngine({
        permissions: { locationForeground: locationModule },
      });

      await engine.check("locationForeground");
      expect(engine.getLastLocationAccuracy()).toBe("full");
    });

    it("captures iOS location accuracy 'reduced' from request response", async () => {
      const locationModule = {
        get: vi.fn().mockResolvedValue({ status: "denied", canAskAgain: true }),
        request: vi.fn().mockResolvedValue({
          status: "granted",
          canAskAgain: true,
          ios: { accuracy: "reduced" },
        }),
      };
      const engine = createExpoEngine({
        permissions: { locationForeground: locationModule },
      });

      await engine.request("locationForeground");
      expect(engine.getLastLocationAccuracy()).toBe("reduced");
    });

    it.each([
      ["fine", "full"],
      ["coarse", "reduced"],
    ])("reports the Android accuracy %s as %s", async (accuracy, expected) => {
      const answer = async () => ({ status: "granted", canAskAgain: true, android: { accuracy } });
      const engine = createExpoEngine({
        permissions: { locationForeground: { get: answer, request: answer } },
      });

      await engine.check("locationForeground");

      expect(engine.getMetadata?.()).toEqual({ locationAccuracy: expected });
    });

    it("getMetadata returns empty object before any location call", () => {
      const engine = createExpoEngine({ permissions: {} });
      expect(engine.getMetadata?.()).toEqual({});
    });

    it("getMetadata returns locationAccuracy after a location check", async () => {
      const locationModule = {
        get: vi.fn().mockResolvedValue({
          status: "granted",
          canAskAgain: true,
          ios: { accuracy: "reduced" },
        }),
        request: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
      };
      const engine = createExpoEngine({
        permissions: { locationForeground: locationModule },
      });

      await engine.check("locationForeground");
      expect(engine.getMetadata?.()).toEqual({ locationAccuracy: "reduced" });
    });

    it("does not overwrite location accuracy from non-location permissions", async () => {
      const locationModule = {
        get: vi.fn().mockResolvedValue({
          status: "granted",
          canAskAgain: true,
          ios: { accuracy: "full" },
        }),
        request: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
      };
      const cameraModule = createMockModule();
      const engine = createExpoEngine({
        permissions: { locationForeground: locationModule, camera: cameraModule },
      });

      await engine.check("locationForeground");
      expect(engine.getLastLocationAccuracy()).toBe("full");

      await engine.check("camera");
      expect(engine.getLastLocationAccuracy()).toBe("full");
    });

    it("user config overrides discovered defaults", async () => {
      const customModule = createMockModule({
        getPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true }),
      });

      const engine = createExpoEngine({
        permissions: { camera: customModule },
      });

      expect(await engine.check("camera")).toBe("granted");
    });
  });

  describe("non-standard module names (ExpoPermissionFunctions)", () => {
    it("works with explicit get/request functions", async () => {
      const getFn = vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true });
      const requestFn = vi.fn().mockResolvedValue({ status: "denied", canAskAgain: false });

      const engine = createExpoEngine({
        permissions: {
          camera: { get: getFn, request: requestFn },
        },
      });

      expect(await engine.check("camera")).toBe("granted");
      expect(getFn).toHaveBeenCalled();

      expect(await engine.request("camera")).toBe("blocked");
      expect(requestFn).toHaveBeenCalled();
    });

    it("simulates expo-camera with getCameraPermissionsAsync", async () => {
      // This is how users would wire up expo-camera
      const mockCamera = {
        getCameraPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "denied", canAskAgain: true }),
        requestCameraPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "granted", canAskAgain: true }),
      };

      const engine = createExpoEngine({
        permissions: {
          camera: {
            get: () => mockCamera.getCameraPermissionsAsync(),
            request: () => mockCamera.requestCameraPermissionsAsync(),
          },
        },
      });

      expect(await engine.check("camera")).toBe("denied");
      expect(await engine.request("camera")).toBe("granted");
    });

    it("simulates expo-location foreground + background as separate entries", async () => {
      const mockLocation = {
        getForegroundPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "granted", canAskAgain: true }),
        requestForegroundPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "granted", canAskAgain: true }),
        getBackgroundPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "denied", canAskAgain: false }),
        requestBackgroundPermissionsAsync: vi
          .fn()
          .mockResolvedValue({ status: "denied", canAskAgain: false }),
      };

      const engine = createExpoEngine({
        permissions: {
          locationForeground: {
            get: () => mockLocation.getForegroundPermissionsAsync(),
            request: () => mockLocation.requestForegroundPermissionsAsync(),
          },
          locationBackground: {
            get: () => mockLocation.getBackgroundPermissionsAsync(),
            request: () => mockLocation.requestBackgroundPermissionsAsync(),
          },
        },
      });

      expect(await engine.check("locationForeground")).toBe("granted");
      expect(await engine.check("locationBackground")).toBe("blocked");
    });
  });

  describe("createExpoEngine — limited status mapping", () => {
    it("maps granted + accessPrivileges limited to limited", async () => {
      const engine = createExpoEngine({
        permissions: {
          mediaLibrary: {
            get: async () => ({
              status: "granted",
              canAskAgain: true,
              accessPrivileges: "limited",
            }),
            request: async () => ({
              status: "granted",
              canAskAgain: true,
              accessPrivileges: "limited",
            }),
          },
        },
      });

      expect(await engine.check("mediaLibrary")).toBe("limited");
      expect(await engine.request("mediaLibrary")).toBe("limited");
    });

    it("maps granted + accessPrivileges all to granted", async () => {
      const engine = createExpoEngine({
        permissions: {
          mediaLibrary: {
            get: async () => ({ status: "granted", canAskAgain: true, accessPrivileges: "all" }),
            request: async () => ({
              status: "granted",
              canAskAgain: true,
              accessPrivileges: "all",
            }),
          },
        },
      });

      expect(await engine.check("mediaLibrary")).toBe("granted");
    });

    it("maps a literal limited status to limited", async () => {
      const engine = createExpoEngine({
        permissions: {
          contacts: {
            get: async () => ({ status: "limited", canAskAgain: true }),
            request: async () => ({ status: "limited", canAskAgain: true }),
          },
        },
      });

      expect(await engine.check("contacts")).toBe("limited");
    });
  });

  describe("createExpoEngine — requestFullAccess", () => {
    it("invokes the configured picker and re-checks the permission", async () => {
      const present = vi.fn().mockResolvedValue(undefined);
      let privileges: "all" | "limited" = "limited";
      const engine = createExpoEngine({
        permissions: {
          mediaLibrary: {
            get: async () => ({
              status: "granted",
              canAskAgain: true,
              accessPrivileges: privileges,
            }),
            request: async () => ({
              status: "granted",
              canAskAgain: true,
              accessPrivileges: privileges,
            }),
          },
        },
        fullAccessPickers: {
          mediaLibrary: async () => {
            present();
            privileges = "all";
          },
        },
      });

      const result = await engine.requestFullAccess("mediaLibrary");

      expect(present).toHaveBeenCalled();
      expect(result).toBe("granted");
    });

    it("rejects for permissions without a configured picker", async () => {
      const engine = createExpoEngine({ permissions: {} });

      await expect(engine.requestFullAccess("camera")).rejects.toThrow(
        /not available for "camera"/,
      );
    });
  });
});

describe("createExpoEngine — installed modules", () => {
  const granted = () => vi.fn().mockResolvedValue({ status: "granted", canAskAgain: true });
  const undetermined = () =>
    vi.fn().mockResolvedValue({ status: "undetermined", canAskAgain: true });
  const legacyStub = () =>
    vi.fn().mockRejectedValue(new Error("Import the legacy API from the /legacy entry"));

  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    for (const name of Object.keys(installed)) delete installed[name];
  });

  it("reads camera and microphone from the Camera object of expo-camera", async () => {
    installed["expo-camera"] = {
      Camera: {
        getCameraPermissionsAsync: undetermined(),
        requestCameraPermissionsAsync: granted(),
        getMicrophonePermissionsAsync: granted(),
        requestMicrophonePermissionsAsync: granted(),
      },
    };
    const engine = createExpoEngine();

    expect(await engine.check("camera")).toBe("denied");
    expect(await engine.request("camera")).toBe("granted");
    expect(await engine.check("microphone")).toBe("granted");
    expect(await engine.request("microphone")).toBe("granted");
  });

  it("uses expo-image-picker for camera when expo-camera is not installed", async () => {
    installed["expo-image-picker"] = {
      getCameraPermissionsAsync: undetermined(),
      requestCameraPermissionsAsync: granted(),
    };
    const engine = createExpoEngine();

    expect(await engine.check("camera")).toBe("denied");
    expect(await engine.request("camera")).toBe("granted");
  });

  it("uses expo-audio, then expo-av, for microphone when expo-camera is not installed", async () => {
    installed["expo-av"] = {
      Audio: { getPermissionsAsync: undetermined(), requestPermissionsAsync: granted() },
    };
    expect(await createExpoEngine().check("microphone")).toBe("denied");

    installed["expo-audio"] = {
      getRecordingPermissionsAsync: granted(),
      requestRecordingPermissionsAsync: granted(),
    };
    expect(await createExpoEngine().check("microphone")).toBe("granted");
  });

  it("uses expo-image-picker for mediaLibrary when expo-media-library is not installed", async () => {
    installed["expo-image-picker"] = {
      getMediaLibraryPermissionsAsync: granted(),
      requestMediaLibraryPermissionsAsync: granted(),
    };

    expect(await createExpoEngine().check("mediaLibrary")).toBe("granted");
  });

  it("prefers the current calendar functions over the throwing legacy names", async () => {
    installed["expo-calendar"] = {
      getCalendarPermissions: granted(),
      requestCalendarPermissions: granted(),
      getRemindersPermissions: undetermined(),
      requestRemindersPermissions: granted(),
      getCalendarPermissionsAsync: legacyStub(),
      requestCalendarPermissionsAsync: legacyStub(),
      getRemindersPermissionsAsync: legacyStub(),
      requestRemindersPermissionsAsync: legacyStub(),
    };
    const engine = createExpoEngine();

    expect(await engine.check("calendar")).toBe("granted");
    expect(await engine.request("calendar")).toBe("granted");
    expect(await engine.check("reminders")).toBe("denied");
    expect(await engine.request("reminders")).toBe("granted");
  });

  it("uses the Async calendar functions when they are the only ones", async () => {
    installed["expo-calendar"] = {
      getCalendarPermissionsAsync: granted(),
      requestCalendarPermissionsAsync: granted(),
    };

    expect(await createExpoEngine().check("calendar")).toBe("granted");
  });

  it("covers every other documented key", async () => {
    const standard = () => ({ getPermissionsAsync: granted(), requestPermissionsAsync: granted() });
    installed["expo-location"] = {
      getForegroundPermissionsAsync: granted(),
      requestForegroundPermissionsAsync: granted(),
      getBackgroundPermissionsAsync: granted(),
      requestBackgroundPermissionsAsync: granted(),
    };
    installed["expo-notifications"] = standard();
    installed["expo-contacts"] = standard();
    installed["expo-media-library"] = standard();
    installed["expo-brightness"] = standard();
    installed["expo-screen-capture"] = standard();
    installed["expo-cellular"] = standard();
    installed["expo-sensors"] = { Pedometer: standard(), Accelerometer: standard() };
    installed["expo-av"] = { Audio: standard() };
    installed["expo-audio"] = {
      getRecordingPermissionsAsync: granted(),
      requestRecordingPermissionsAsync: granted(),
    };
    installed["expo-tracking-transparency"] = {
      getTrackingPermissionsAsync: granted(),
      requestTrackingPermissionsAsync: granted(),
    };
    installed["expo-image-picker"] = {
      getCameraPermissionsAsync: granted(),
      requestCameraPermissionsAsync: granted(),
      getMediaLibraryPermissionsAsync: granted(),
      requestMediaLibraryPermissionsAsync: granted(),
    };
    const engine = createExpoEngine();

    for (const key of [
      "location",
      "locationForeground",
      "locationBackground",
      "notifications",
      "contacts",
      "mediaLibrary",
      "imagePickerCamera",
      "imagePickerMediaLibrary",
      "tracking",
      "brightness",
      "audioRecording",
      "audio",
      "screenCapture",
      "cellular",
      "pedometer",
      "accelerometer",
    ]) {
      expect(await engine.check(key), key).toBe("granted");
      expect(await engine.request(key), key).toBe("granted");
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("loads only the module behind the permission being asked for", async () => {
    installed["expo-contacts"] = {
      getPermissionsAsync: granted(),
      requestPermissionsAsync: granted(),
    };
    const engine = createExpoEngine();
    expect(loadExpoModule).not.toHaveBeenCalled();

    await engine.check("contacts");

    expect(loadExpoModule.mock.calls).toEqual([["expo-contacts"]]);
  });

  it("does not load any module for a permission supplied in config", async () => {
    const engine = createExpoEngine({ permissions: { camera: createMockModule() } });

    expect(await engine.check("camera")).toBe("granted");
    expect(loadExpoModule).not.toHaveBeenCalled();
  });

  it("names the packages to install, once, when no module handles a known key", async () => {
    const engine = createExpoEngine();

    expect(await engine.check("camera")).toBe("unavailable");
    expect(await engine.request("camera")).toBe("unavailable");

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/"camera".*expo-camera.*expo-image-picker/s);
  });

  it("lists the known keys when the key itself is unknown", async () => {
    expect(await createExpoEngine().check("camra")).toBe("unavailable");

    expect(warn.mock.calls[0]?.[0]).toMatch(/"camra".*camera.*microphone/s);
  });

  it("opens the contact picker through Contact.presentAccessPicker", async () => {
    let status = "limited";
    const Contact = {
      presentAccessPicker: vi.fn(async function (this: unknown) {
        expect(this).toBe(Contact);
        status = "granted";
      }),
    };
    installed["expo-contacts"] = {
      Contact,
      presentAccessPickerAsync: legacyStub(),
      getPermissionsAsync: async () => ({ status, canAskAgain: true }),
      requestPermissionsAsync: granted(),
    };

    expect(await createExpoEngine().requestFullAccess("contacts")).toBe("granted");
    expect(Contact.presentAccessPicker).toHaveBeenCalledTimes(1);
  });

  it("falls back to presentAccessPickerAsync on older expo-contacts", async () => {
    const presentAccessPickerAsync = vi.fn().mockResolvedValue([]);
    installed["expo-contacts"] = {
      presentAccessPickerAsync,
      getPermissionsAsync: async () => ({ status: "limited", canAskAgain: true }),
      requestPermissionsAsync: granted(),
    };

    expect(await createExpoEngine().requestFullAccess("contacts")).toBe("limited");
    expect(presentAccessPickerAsync).toHaveBeenCalledTimes(1);
  });

  it("opens the photo picker through presentPermissionsPicker", async () => {
    const presentPermissionsPicker = vi.fn().mockResolvedValue(undefined);
    installed["expo-media-library"] = {
      presentPermissionsPicker,
      presentPermissionsPickerAsync: legacyStub(),
      getPermissionsAsync: async () => ({
        status: "granted",
        canAskAgain: true,
        accessPrivileges: "limited",
      }),
      requestPermissionsAsync: granted(),
    };
    const engine = createExpoEngine();

    expect(await engine.requestFullAccess("mediaLibrary")).toBe("limited");
    expect(presentPermissionsPicker).toHaveBeenCalledTimes(1);
  });
});

describe("Permissions (Expo keys)", () => {
  it("uses the names of the react-native-permissions constants", () => {
    expect(Permissions.CAMERA).toBe("camera");
    expect(Permissions.MICROPHONE).toBe("microphone");
    expect(Permissions.CONTACTS).toBe("contacts");
    expect(Permissions.CALENDARS).toBe("calendar");
    expect(Permissions.LOCATION_WHEN_IN_USE).toBe("locationForeground");
    expect(Permissions.LOCATION_ALWAYS).toBe("locationBackground");
    expect(Permissions.PHOTO_LIBRARY).toBe("mediaLibrary");
    expect(Permissions.MOTION).toBe("pedometer");
    expect(Permissions.NOTIFICATIONS).toBe("notifications");
    expect(Permissions.IOS.APP_TRACKING_TRANSPARENCY).toBe("tracking");
    expect(Permissions.IOS.REMINDERS).toBe("reminders");
    expect(Permissions.BUNDLES.LOCATION_BACKGROUND).toEqual([
      "locationForeground",
      "locationBackground",
    ]);
  });
});
