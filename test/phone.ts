import { act } from "react-test-renderer";
import { vi } from "vitest";
import type { ExpoPackage, NativePermissions } from "../src/system/load-package";
import type { CheckedStatus } from "../src/types";
import { reactNative, setAppState } from "./harness";

export type Access = "undetermined" | "granted" | "once" | "limited" | "refused";
type Choice = Exclude<Access, "undetermined"> | "closed";
type Os = "ios" | "android";

const HUMAN_MS = 2_000;
const SYSTEM_MS = 100;
const NATIVE_PATIENCE_MS = 250;
const MEDIA = /READ_MEDIA_(IMAGES|VIDEO)$/;

const NATIVE_NAMES: Record<Os, Record<string, readonly string[]>> = {
  ios: {
    camera: ["ios.permission.CAMERA"],
    microphone: ["ios.permission.MICROPHONE"],
    location: ["ios.permission.LOCATION_WHEN_IN_USE"],
    backgroundLocation: ["ios.permission.LOCATION_ALWAYS"],
    photos: ["ios.permission.PHOTO_LIBRARY"],
    contacts: ["ios.permission.CONTACTS"],
    tracking: ["ios.permission.APP_TRACKING_TRANSPARENCY"],
  },
  android: {
    camera: ["android.permission.CAMERA"],
    microphone: ["android.permission.RECORD_AUDIO"],
    location: [
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
    ],
    backgroundLocation: ["android.permission.ACCESS_BACKGROUND_LOCATION"],
    photos: [
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
    ],
    contacts: ["android.permission.READ_CONTACTS", "android.permission.WRITE_CONTACTS"],
  },
};

const packages: Partial<Record<ExpoPackage | "react-native-permissions", unknown>> = {};

export const packageLoader = {
  loadPackage: (name: ExpoPackage) => packages[name] ?? null,
  loadNativePermissions: () => packages["react-native-permissions"] ?? null,
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function pass(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

export const settle = () => pass(500);

export class Phone {
  readonly dialogs: string[] = [];
  readonly requests: string[] = [];
  readonly pickers: string[] = [];
  settingsVisits = 0;
  openingMs = 0;
  refusingMs = SYSTEM_MS;
  checkingMs = 0;
  isSilent = false;
  #access = new Map<string, Access>();
  #refusals = new Map<string, number>();
  #isFlagged = new Set<string>();
  #askedMedia = new Set<string>();
  #dialog: { name: string; close: (choice: Choice) => void } | null = null;
  #picker: (() => void) | null = null;
  #lost: Array<() => void> = [];

  constructor(
    readonly os: Os,
    readonly source: "expo" | "react-native-permissions",
  ) {
    reactNative.Platform.OS = os;
    reactNative.Platform.Version = os === "ios" ? "18.0" : 36;
    reactNative.Linking.openSettings.mockImplementation(async () => this.#openSettings());
    reactNative.TurboModuleRegistry.get.mockImplementation((name) =>
      os === "android" && name === "PermissionsAndroid" ? this.#androidModule() : null,
    );
    for (const name of Object.keys(packages)) Reflect.deleteProperty(packages, name);
    Object.assign(
      packages,
      source === "expo"
        ? this.#expoModules()
        : { "react-native-permissions": this.#nativePackage() },
    );
  }

  get openDialog(): string | null {
    return this.#dialog?.name ?? null;
  }

  set(name: string, access: Access, refusals = access === "refused" ? 2 : 0) {
    this.#access.set(name, access);
    this.#refusals.set(name, refusals);
    if (access === "undetermined") this.#isFlagged.delete(name);
    if (name === "photos") this.#askedMedia.clear();
  }

  async answer(choice: Choice, after = HUMAN_MS) {
    await pass(after);
    await act(async () => {
      if (!this.#dialog) throw new Error("No dialog is open");
      this.#dialog.close(choice);
      await vi.advanceTimersByTimeAsync(0);
    });
    await settle();
  }

  async openPickerFor(ms: number) {
    await act(async () => {
      if (!this.#dialog) throw new Error("No dialog is open");
      const { name, close } = this.#dialog;
      this.#dialog = { name, close };
      this.#picker = () => close("limited");
      setAppState("active");
    });
    await pass(ms);
  }

  async closePicker() {
    await act(async () => {
      this.#picker?.();
      await vi.advanceTimersByTimeAsync(0);
    });
    await settle();
  }

  allow = (after?: number) => this.answer("granted", after);
  refuse = (after?: number) => this.answer("refused", after);

  async returnFromSettings(change: () => void = () => {}, after = 10_000) {
    await pass(after);
    await act(async () => {
      change();
      const isCovered = this.os === "ios" && this.#dialog !== null;
      setAppState(isCovered ? "inactive" : "active");
      await vi.advanceTimersByTimeAsync(SYSTEM_MS * 5);
    });
  }

  async leaveAndReturn(change: () => void = () => {}, after = 10_000) {
    await act(async () => setAppState("background"));
    await this.returnFromSettings(change, after);
  }

  async deliverLostAnswers() {
    await act(async () => {
      for (const deliver of this.#lost.splice(0)) deliver();
      await vi.advanceTimersByTimeAsync(0);
    });
  }

  #openSettings() {
    this.settingsVisits += 1;
    setAppState("background");
  }

  async #openDialog(name: string) {
    this.dialogs.push(name);
    const choice = await new Promise<Choice>((close) => {
      this.#dialog = { name, close };
    });
    this.#dialog = null;
    this.#decide(name, choice);
  }

  async #openLate(name: string) {
    await wait(this.openingMs);
    setAppState("inactive");
    await this.#openDialog(name);
    setAppState("active");
  }

  #read(name: string): Access {
    return this.#access.get(name) ?? "undetermined";
  }

  #decide(name: string, choice: Choice) {
    if (choice === "closed") return;
    this.#access.set(name, choice);
    const isPartial = name === "photos" && choice === "limited";
    if (choice !== "refused" && !isPartial) return;
    this.#refusals.set(name, (this.#refusals.get(name) ?? 0) + 1);
  }

  #canAsk(name: string): boolean {
    const access = this.#read(name);
    if (this.os === "ios") {
      const isAfterOnce = name === "backgroundLocation" && this.#read("location") !== "granted";
      return access === "undetermined" && !isAfterOnce;
    }
    if (access === "granted" || access === "once") return false;
    const hasPicker = name === "photos" && access === "limited";
    return hasPicker || (this.#refusals.get(name) ?? 0) < 2;
  }

  #hasAccess(name: string): boolean {
    return ["granted", "once", "limited"].includes(this.#read(name));
  }

  async #ask(name: string): Promise<void> {
    this.requests.push(name);
    if (this.isSilent) {
      await new Promise<void>((resolve) => this.#lost.push(resolve));
      return;
    }
    const isAsked = this.#canAsk(name);
    if (isAsked && name === "backgroundLocation" && this.openingMs > NATIVE_PATIENCE_MS) {
      void this.#openLate(name);
      await wait(NATIVE_PATIENCE_MS);
      this.#isFlagged.add(name);
      return;
    }
    if (this.os === "android") setAppState("background");
    else if (isAsked) setAppState("inactive");

    if (isAsked) {
      await this.#openDialog(name);
    } else if (this.os === "android") {
      await wait(this.refusingMs);
    } else if (name === "backgroundLocation" && this.#read(name) === "undetermined") {
      await wait(this.source === "expo" ? 1_500 : NATIVE_PATIENCE_MS);
      this.#access.set(name, "refused");
    }
    if (this.os === "android" && !this.#hasAccess(name) && !this.#hasRationale(name)) {
      this.#isFlagged.add(name);
    }
    if (this.os === "android") setAppState("active");
    else if (isAsked) queueMicrotask(() => setAppState("active"));
  }

  async #takeTimeToCheck() {
    if (this.checkingMs > 0) await wait(this.checkingMs);
  }

  #hasRationale(name: string): boolean {
    return this.#refusals.get(name) === 1;
  }

  #androidModule() {
    return {
      shouldShowRequestPermissionRationale: async (nativeName: string) =>
        this.#hasRationale(this.#nameOf(nativeName)),
    };
  }

  #nativeStatus(name: string, isAnswer: boolean): CheckedStatus {
    const access = this.#read(name);
    if (access === "limited") return "limited";
    if (this.#hasAccess(name)) return "granted";
    if (this.os === "ios") {
      return access === "refused" || this.#isFlagged.has(name) ? "blocked" : "denied";
    }
    return isAnswer && !this.#hasRationale(name) ? "blocked" : "denied";
  }

  #isLeftOut(nativeName: string): boolean {
    const isAsked = this.#askedMedia.size === 0 || this.#askedMedia.has(nativeName);
    return MEDIA.test(nativeName) && !isAsked;
  }

  #nativeStatuses(nativeNames: readonly string[], isAnswer: boolean) {
    return Object.fromEntries(
      nativeNames.map((nativeName): [string, CheckedStatus] => {
        const name = this.#nameOf(nativeName);
        const status = this.#nativeStatus(name, isAnswer);
        if (this.#isLeftOut(nativeName)) return [nativeName, "denied"];
        if (this.os === "ios" || status !== "limited") return [nativeName, status];
        const isPartial = /COARSE_LOCATION|USER_SELECTED/.test(nativeName);
        return [nativeName, isPartial ? "granted" : "denied"];
      }),
    );
  }

  #nameOf(nativeName: string): string {
    const entries = Object.entries(NATIVE_NAMES[this.os]);
    const entry = entries.find(([, nativeNames]) => nativeNames.includes(nativeName));
    if (!entry) throw new Error(`The phone does not know ${nativeName}`);
    return entry[0];
  }

  #nativePackage(): NativePermissions {
    return {
      checkMultiple: async (names) => {
        await this.#takeTimeToCheck();
        return this.#nativeStatuses(names, false);
      },
      requestMultiple: async (names) => {
        for (const name of names.filter((each) => MEDIA.test(each))) this.#askedMedia.add(name);
        for (const name of new Set(names.map((nativeName) => this.#nameOf(nativeName)))) {
          await this.#ask(name);
        }
        return this.#nativeStatuses(names, true);
      },
      checkNotifications: async () => {
        await this.#takeTimeToCheck();
        return { status: this.#nativeStatus("notifications", false) };
      },
      requestNotifications: async () => {
        await this.#ask("notifications");
        return { status: this.#nativeStatus("notifications", true) };
      },
      openSettings: async () => this.#openSettings(),
      openPhotoPicker: async () => {
        this.pickers.push("photos");
        if (this.isSilent) await new Promise<void>((resolve) => this.#lost.push(resolve));
      },
      openContactPicker: async () => {
        this.pickers.push("contacts");
      },
    };
  }

  #expoResponse(name: string) {
    const access = this.#read(name);
    const canAskAgain =
      this.os === "ios"
        ? access !== "refused"
        : !this.#isFlagged.has(name) || this.#hasRationale(name);
    if (!this.#hasAccess(name)) {
      return { status: access === "refused" ? "denied" : "undetermined", canAskAgain };
    }
    const isLimited = access === "limited";
    const hasPrivileges = name === "photos" || name === "contacts";
    return {
      status: "granted",
      canAskAgain: true,
      ...(hasPrivileges ? { accessPrivileges: isLimited ? "limited" : "all" } : {}),
      ...(name === "location" ? { [this.os]: { accuracy: isLimited ? "reduced" : "full" } } : {}),
    };
  }

  #expoModules() {
    const functionsFor = (name: string, get: string, request: string) => ({
      [get]: async () => {
        await this.#takeTimeToCheck();
        return this.#expoResponse(name);
      },
      [request]: async () => {
        await this.#ask(name);
        return this.#expoResponse(name);
      },
    });
    return {
      "expo-camera": {
        Camera: {
          ...functionsFor("camera", "getCameraPermissionsAsync", "requestCameraPermissionsAsync"),
          ...functionsFor(
            "microphone",
            "getMicrophonePermissionsAsync",
            "requestMicrophonePermissionsAsync",
          ),
        },
      },
      "expo-location": {
        ...functionsFor(
          "location",
          "getForegroundPermissionsAsync",
          "requestForegroundPermissionsAsync",
        ),
        ...functionsFor(
          "backgroundLocation",
          "getBackgroundPermissionsAsync",
          "requestBackgroundPermissionsAsync",
        ),
      },
      "expo-media-library": {
        ...functionsFor("photos", "getPermissionsAsync", "requestPermissionsAsync"),
        presentPermissionsPicker: async () => {
          this.pickers.push("photos");
        },
      },
      "expo-contacts": {
        ...functionsFor("contacts", "getPermissionsAsync", "requestPermissionsAsync"),
        presentAccessPickerAsync: async () => {
          this.pickers.push("contacts");
        },
      },
      "expo-tracking-transparency": functionsFor(
        "tracking",
        "getTrackingPermissionsAsync",
        "requestTrackingPermissionsAsync",
      ),
    };
  }
}
