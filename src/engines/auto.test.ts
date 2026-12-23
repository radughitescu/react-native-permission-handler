import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Linking: { openSettings: vi.fn().mockResolvedValue(undefined) },
  Platform: { OS: "ios", Version: "18.0" },
}));

const rnp = {
  check: vi.fn(),
  request: vi.fn(),
  openSettings: vi.fn(),
  checkNotifications: vi.fn(),
  requestNotifications: vi.fn(),
  openPhotoPicker: vi.fn(),
  openContactPicker: vi.fn(),
};
const loadRNP = vi.fn();
vi.mock("./rnp-module", () => ({ loadRNP: () => loadRNP() }));

const installed: Record<string, unknown> = {};
vi.mock("./expo-modules", () => ({
  loadExpoModule: (name: string) => installed[name] ?? null,
}));

import { Linking } from "react-native";
import { createAutoEngine } from "./auto";

function expoModule(status: string) {
  return {
    getPermissionsAsync: vi.fn().mockResolvedValue({ status, canAskAgain: true }),
    requestPermissionsAsync: vi.fn().mockResolvedValue({ status, canAskAgain: true }),
  };
}

describe("createAutoEngine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const name of Object.keys(installed)) delete installed[name];
    loadRNP.mockReturnValue(rnp);
  });

  it("sends native identifiers to react-native-permissions", async () => {
    rnp.check.mockResolvedValue("blocked");
    rnp.request.mockResolvedValue("granted");
    const engine = createAutoEngine();

    expect(await engine.check("ios.permission.CAMERA")).toBe("blocked");
    expect(await engine.request("android.permission.CAMERA")).toBe("granted");
    expect(rnp.check).toHaveBeenCalledWith("ios.permission.CAMERA");
    expect(rnp.request).toHaveBeenCalledWith("android.permission.CAMERA");
  });

  it("sends Expo keys to Expo modules without loading react-native-permissions", async () => {
    installed["expo-contacts"] = expoModule("granted");
    const engine = createAutoEngine();

    expect(await engine.check("contacts")).toBe("granted");
    expect(await engine.request("contacts")).toBe("granted");
    expect(loadRNP).not.toHaveBeenCalled();
  });

  it("prefers react-native-permissions for notifications when it is installed", async () => {
    installed["expo-notifications"] = expoModule("undetermined");
    rnp.checkNotifications.mockResolvedValue({ status: "granted", settings: {} });

    expect(await createAutoEngine().check("notifications")).toBe("granted");
  });

  it("uses expo-notifications when react-native-permissions is missing", async () => {
    loadRNP.mockReturnValue(null);
    installed["expo-notifications"] = expoModule("undetermined");

    expect(await createAutoEngine().check("notifications")).toBe("denied");
  });

  it("names the missing package for a native identifier", async () => {
    loadRNP.mockReturnValue(null);
    const engine = createAutoEngine();

    await expect(engine.check("ios.permission.CAMERA")).rejects.toThrow(
      /"ios\.permission\.CAMERA" needs react-native-permissions/,
    );
    await expect(engine.request("ios.permission.CAMERA")).rejects.toThrow(
      /needs react-native-permissions/,
    );
  });

  it("opens the app settings when no permission library is installed", async () => {
    loadRNP.mockReturnValue(null);
    const engine = createAutoEngine();

    await engine.openSettings();
    await engine.openSettings("camera");
    await engine.openSettings("ios.permission.CAMERA");
    await engine.openSettings("notifications");

    expect(Linking.openSettings).toHaveBeenCalledTimes(4);
  });

  it("opens settings through react-native-permissions for its own identifiers", async () => {
    const engine = createAutoEngine();

    await engine.openSettings("notifications");

    expect(rnp.openSettings).toHaveBeenCalledWith("notifications");
    expect(Linking.openSettings).not.toHaveBeenCalled();
  });

  it("routes requestFullAccess the same way", async () => {
    rnp.openPhotoPicker.mockResolvedValue(undefined);
    rnp.check.mockResolvedValue("limited");
    installed["expo-media-library"] = {
      ...expoModule("granted"),
      presentPermissionsPicker: vi.fn().mockResolvedValue(undefined),
    };
    const engine = createAutoEngine();

    expect(await engine.requestFullAccess?.("ios.permission.PHOTO_LIBRARY")).toBe("limited");
    expect(await engine.requestFullAccess?.("mediaLibrary")).toBe("granted");
  });

  it("exposes the location accuracy captured from expo-location", async () => {
    installed["expo-location"] = {
      getForegroundPermissionsAsync: vi
        .fn()
        .mockResolvedValue({ status: "granted", canAskAgain: true, ios: { accuracy: "reduced" } }),
      requestForegroundPermissionsAsync: vi.fn(),
    };
    const engine = createAutoEngine();
    expect(engine.getMetadata?.()).toEqual({});

    await engine.check("locationForeground");

    expect(engine.getMetadata?.()).toEqual({ locationAccuracy: "reduced" });
  });
});
