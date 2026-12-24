import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catchRejections, resetHarness, spyOnConsole } from "../../test/harness";
import { Phone, pass, settle } from "../../test/phone";
import type { PermissionEvent, PermissionOptions, PromptProps } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { openPermission } from "../../test/screen";
import { configurePermissions, resetConfig } from "../flow/config";
import { forgetEverything } from "../flow/reset";

const prePrompt = { title: "Scan codes", message: "The camera reads the code." };
const withPrePrompt: PermissionOptions = { prePrompt };

const PRE_PROMPT = {
  ios: ["Scan codes", "The camera reads the code.", "Continue"],
  android: ["Scan codes", "The camera reads the code.", "Continue", "Not Now"],
};
const BLOCKED_PROMPT = {
  ios: [
    "Camera access is off",
    "To use this feature, turn on Camera in Settings.",
    "Open Settings",
    "Not Now",
  ],
  android: [
    "Camera access is off",
    "To use this feature, tap Permissions in Settings and allow Camera.",
    "Open Settings",
    "Not Now",
  ],
};

const PHONES = [
  ["ios", "expo"],
  ["ios", "react-native-permissions"],
  ["android", "expo"],
  ["android", "react-native-permissions"],
] as const;
const IPHONES = PHONES.filter(([os]) => os === "ios");
const ANDROIDS = PHONES.filter(([os]) => os === "android");

let output: ReturnType<typeof spyOnConsole>;

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
});

afterEach(async () => {
  resetHarness();
  await vi.advanceTimersByTimeAsync(0);
  forgetEverything();
  resetConfig();
  output.restore();
  vi.useRealTimers();
});

describe.each(PHONES)("on %s with %s", (os, source) => {
  let phone: Phone;

  beforeEach(() => {
    phone = new Phone(os, source);
  });

  describe("the status", () => {
    it("is unknown until the first check, which opens nothing", async () => {
      phone.set("camera", "granted");
      const camera = openPermission("camera", withPrePrompt);
      expect(camera.current).toMatchObject({ status: "unknown", isGranted: false });

      await settle();

      expect(camera.current).toMatchObject({
        status: "granted",
        statuses: { camera: "granted" },
        isGranted: true,
      });
      expect(camera.texts()).toEqual([]);
      expect(phone.dialogs).toEqual([]);
    });

    it("is fresh after each return to the app", async () => {
      const camera = openPermission("camera");
      await settle();
      expect(camera.current.status).toBe("denied");

      await phone.leaveAndReturn(() => phone.set("camera", "granted"));
      expect(camera.current.status).toBe("granted");

      await phone.leaveAndReturn(() => phone.set("camera", "undetermined"));
      expect(camera.current.status).toBe("denied");
    });

    it("counts limited access as granted", async () => {
      phone.set("photos", "limited");
      const photos = openPermission("photos");
      await settle();
      expect(photos.current).toMatchObject({ status: "limited", isGranted: true });
    });

    it("of a list is the one that stands in the way", async () => {
      phone.set("camera", "granted");
      const both = openPermission(["camera", "microphone"]);
      await settle();
      expect(both.current).toMatchObject({
        status: "denied",
        statuses: { camera: "granted", microphone: "denied" },
        isGranted: false,
      });
    });

    it("of background location needs location, too", async () => {
      phone.set("backgroundLocation", "granted");
      const background = openPermission("backgroundLocation");
      await settle();
      expect(background.current.status).toBe("denied");

      await phone.leaveAndReturn(() => phone.set("location", "granted"));
      expect(background.current.status).toBe("granted");
    });
  });

  describe("request()", () => {
    it.each(["granted", "limited"] as const)(
      "opens nothing when access is there: %s",
      async (access) => {
        phone.set("photos", access);
        const photos = openPermission("photos", withPrePrompt);
        expect((await photos.request()).value).toBe(true);
        expect(photos.texts()).toEqual([]);
        expect(phone.requests).toEqual([]);
      },
    );

    it("asks the system directly without a pre-prompt", async () => {
      const camera = openPermission("camera");
      const answer = await camera.request();
      expect(phone.openDialog).toBe("camera");
      expect(answer.value).toBe("none");

      await phone.allow();

      expect(answer.value).toBe(true);
      expect(camera.current.status).toBe("granted");
    });

    it("explains first, then asks the system", async () => {
      const camera = openPermission("camera", withPrePrompt);
      const answer = await camera.request();
      expect(camera.texts()).toEqual(PRE_PROMPT[os]);
      expect(phone.dialogs).toEqual([]);

      await camera.tap("Continue");
      expect(camera.texts()).toEqual([]);
      expect(phone.openDialog).toBe("camera");

      await phone.allow();
      expect(answer.value).toBe(true);
    });

    it("ends with a refusal in the dialog, and opens nothing after it", async () => {
      const camera = openPermission("camera", withPrePrompt);
      const answer = await camera.request();
      await camera.tap("Continue");
      await phone.refuse();

      expect(answer.value).toBe(false);
      await pass(60_000);
      expect(camera.texts()).toEqual([]);
      expect(phone.dialogs).toEqual(["camera"]);
      expect(output.all()).toEqual([]);
    });

    it("shows the way to Settings when the permission is blocked", async () => {
      phone.set("camera", "refused");
      const camera = openPermission("camera");
      const answer = await camera.request();

      expect(camera.texts()).toEqual(BLOCKED_PROMPT[os]);
      expect(camera.current.status).toBe("blocked");
      expect(phone.dialogs).toEqual([]);

      await camera.tap("Not Now");
      expect(answer.value).toBe(false);
      expect(camera.texts()).toEqual([]);
    });

    it("goes on when access was given in Settings", async () => {
      phone.set("camera", "refused");
      const camera = openPermission("camera");
      const answer = await camera.request();
      await camera.tap("Open Settings");
      expect(phone.settingsVisits).toBe(1);
      expect(camera.texts()).toEqual(BLOCKED_PROMPT[os]);
      expect(answer.value).toBe("none");

      await phone.returnFromSettings(() => phone.set("camera", "granted"));

      expect(answer.value).toBe(true);
      expect(camera.texts()).toEqual([]);
    });

    it("keeps the way to Settings open when nothing changed there", async () => {
      phone.set("camera", "refused");
      const camera = openPermission("camera");
      const answer = await camera.request();
      for (const visit of [1, 2, 3]) {
        await camera.tap("Open Settings");
        await phone.returnFromSettings();
        expect(phone.settingsVisits).toBe(visit);
        expect(camera.texts()).toEqual(BLOCKED_PROMPT[os]);
        expect(answer.value).toBe("none");
      }
      const { length } = phone.requests;
      await pass(60_000);
      expect(phone.requests).toHaveLength(length);
      expect(phone.dialogs).toEqual([]);
    });

    it("gives the dialog a second chance after a choice in Settings", async () => {
      phone.set("location", "refused");
      const location = openPermission("location");
      const answer = await location.request();
      await location.tap("Open Settings");
      await phone.returnFromSettings(() => phone.set("location", "undetermined"));
      expect(phone.openDialog).toBe("location");

      await phone.allow();

      expect(answer.value).toBe(true);
      expect(location.texts()).toEqual([]);
    });

    it("closes the way to Settings after a refusal of that second chance", async () => {
      phone.set("location", "refused");
      const location = openPermission("location");
      const answer = await location.request();
      await location.tap("Open Settings");
      await phone.returnFromSettings(() => phone.set("location", "undetermined"));
      await phone.refuse();

      expect(answer.value).toBe(false);
      expect(location.texts()).toEqual([]);
    });

    it("opens nothing for a blocked permission when the prompt is turned off", async () => {
      phone.set("camera", "refused");
      const camera = openPermission("camera", { blockedPrompt: false });
      expect((await camera.request()).value).toBe(false);
      expect(camera.current.status).toBe("blocked");
      expect(camera.texts()).toEqual([]);
    });

    it("hands the answer of one dialog to every caller", async () => {
      const camera = openPermission("camera");
      const answers = [await camera.request(), await camera.request()];
      await phone.allow();
      expect(answers.map((answer) => answer.value)).toEqual([true, true]);
      expect(phone.dialogs).toEqual(["camera"]);
    });

    it("notices access that arrives while a prompt is open", async () => {
      const camera = openPermission("camera", withPrePrompt);
      const answer = await camera.request();
      await phone.leaveAndReturn(() => phone.set("camera", "granted"));
      expect(answer.value).toBe(true);
      expect(camera.texts()).toEqual([]);
      expect(phone.dialogs).toEqual([]);
    });
  });

  describe("request() for a list", () => {
    it("explains once and opens one dialog after the other", async () => {
      const both = openPermission(["camera", "microphone"], withPrePrompt);
      const answer = await both.request();
      await both.tap("Continue");
      expect(phone.dialogs).toEqual(["camera"]);

      await phone.allow();
      expect(both.texts()).toEqual([]);
      expect(phone.dialogs).toEqual(["camera", "microphone"]);

      await phone.allow();
      expect(answer.value).toBe(true);
      expect(both.current.statuses).toEqual({ camera: "granted", microphone: "granted" });
    });

    it("stops at the first refusal", async () => {
      const both = openPermission(["camera", "microphone"]);
      const answer = await both.request();
      await phone.refuse();
      await settle();
      expect(answer.value).toBe(false);
      expect(phone.dialogs).toEqual(["camera"]);
    });

    it("asks only for what is missing", async () => {
      phone.set("camera", "granted");
      const both = openPermission(["camera", "microphone"]);
      await both.request();
      expect(phone.requests).toEqual(["microphone"]);
    });

    it("names what is blocked, and explains before the first dialog", async () => {
      phone.set("microphone", "refused");
      const both = openPermission(["camera", "microphone"], withPrePrompt);
      const answer = await both.request();
      if (os === "android") {
        await both.tap("Continue");
        await phone.allow();
        await settle();
      }
      expect(both.texts()[0]).toBe("Microphone access is off");

      await both.tap("Open Settings");
      await phone.returnFromSettings(() => phone.set("microphone", "granted"));
      if (os === "ios") {
        expect(both.texts()).toEqual([]);
        await pass(600);
        expect(phone.dialogs).toEqual([]);
        expect(both.texts()[0]).toBe("Scan codes");
        await both.tap("Continue");
        await phone.allow();
      }
      expect(answer.value).toBe(true);
      expect(both.texts()).toEqual([]);
      expect(phone.dialogs).toEqual(["camera"]);
    });

    it("asks the app for a prompt about what is blocked, and for nothing else", async () => {
      const render = vi.fn(({ permissions }: PromptProps) => permissions.join(" and "));
      const blockedPrompt = vi.fn(() => ({ render }));
      configurePermissions({ blockedPrompt });
      phone.set("microphone", "refused");
      const both = openPermission(["camera", "microphone"]);
      await both.request();
      if (os === "android") {
        await phone.allow();
        await settle();
      }
      expect(both.texts()).toEqual(["microphone"]);
      expect(blockedPrompt).toHaveBeenLastCalledWith(["microphone"]);
    });

    it("closes the way to Settings before the next dialog", async () => {
      phone.set("camera", "refused");
      const both = openPermission(["camera", "microphone"]);
      await both.request();
      expect(both.texts()[0]).toBe("Camera access is off");
      await both.tap("Open Settings");
      await phone.returnFromSettings(() => phone.set("camera", "granted"));
      expect(phone.openDialog).toBe("microphone");
      expect(both.texts()).toEqual([]);
    });

    it("names what is still blocked after a visit to Settings", async () => {
      phone.set("camera", "refused");
      phone.set("microphone", "refused");
      const both = openPermission(["camera", "microphone"]);
      await both.request();
      expect(both.texts()[0]).toBe(
        os === "ios" ? "Camera and microphone access is off" : "Camera access is off",
      );
      await both.tap("Open Settings");
      await phone.returnFromSettings(() => phone.set("camera", "granted"));
      await settle();
      expect(both.texts()[0]).toBe("Microphone access is off");
    });

    it.each(["granted", "limited"] as const)(
      "opens one dialog for photos and videos, which the system gives together: %s",
      async (access) => {
        phone.checkingMs = 5;
        const media = openPermission(["photos", "videos"]);
        const answer = await media.request();
        await phone.answer(access);
        expect(answer.value).toBe(true);
        expect(phone.dialogs).toEqual(["photos"]);
        expect(media.current.statuses).toEqual({ photos: access, videos: access });
      },
    );

    it("asks once for a permission that is listed twice", async () => {
      const twice = openPermission(["location", "backgroundLocation"]);
      const answer = await twice.request();
      await phone.allow();
      await phone.allow();
      expect(answer.value).toBe(true);
      expect(phone.dialogs).toEqual(["location", "backgroundLocation"]);
    });
  });

  describe("request() for background location", () => {
    it("asks for location first", async () => {
      const background = openPermission("backgroundLocation");
      const answer = await background.request();
      expect(phone.dialogs).toEqual(["location"]);
      await phone.allow();
      expect(phone.dialogs).toEqual(["location", "backgroundLocation"]);
      await phone.allow();
      expect(answer.value).toBe(true);
    });

    it("ends when the user keeps access in use only", async () => {
      const background = openPermission("backgroundLocation");
      const answer = await background.request();
      await phone.allow();
      await phone.refuse();
      expect(answer.value).toBe(false);
      await pass(5_000);
      expect(background.texts()).toEqual([]);
      expect(background.current.isGranted).toBe(false);
    });
  });

  describe("without an answer", () => {
    it("fails with the error of the package", async () => {
      phone.isSilent = true;
      const camera = openPermission("camera");
      const answer = await camera.request();
      await pass(5_000);
      expect(answer.value).toBe(os === "ios" ? false : "none");
      if (os === "android") expect(camera.texts()).toEqual(BLOCKED_PROMPT.android);
    });

    it("can ask again", async () => {
      phone.isSilent = true;
      const camera = openPermission("camera", { blockedPrompt: false });
      await camera.request();
      await pass(5_000);

      phone.isSilent = false;
      const answer = await camera.request();
      if (os === "android") {
        expect(answer.value).toBe(false);
        await phone.leaveAndReturn();
        await camera.request();
      }
      await phone.allow();
      expect(camera.current.status).toBe("granted");
    });

    it("still counts access that arrives late", async () => {
      phone.isSilent = true;
      const camera = openPermission("camera", { blockedPrompt: false });
      expect((await camera.request()).value).toBe("none");
      await pass(5_000);

      phone.set("camera", "granted");
      await phone.deliverLostAnswers();

      expect(camera.current.status).toBe("granted");
    });
  });

  it("reports every step of the flow", async () => {
    const events: PermissionEvent[] = [];
    configurePermissions({ onEvent: (event) => events.push(event) });
    const camera = openPermission("camera", withPrePrompt);
    await camera.request();
    await camera.tap("Continue");
    await phone.allow();

    const isChange = (event: PermissionEvent) => event.type === "statusChanged";
    expect(events.filter((event) => !isChange(event))).toEqual([
      { type: "prePromptShown", permissions: ["camera"], status: "denied" },
      { type: "prePromptConfirmed", permissions: ["camera"], status: "denied" },
      { type: "dialogAnswered", permissions: ["camera"], status: "granted" },
    ]);
    expect(events.filter(isChange)).toEqual([
      { type: "statusChanged", permissions: ["camera"], status: "granted" },
    ]);
  });

  it("reports the way through Settings", async () => {
    phone.set("camera", "refused");
    const events: string[] = [];
    configurePermissions({
      onEvent: ({ type, permissions, status }) => events.push(`${type} ${permissions} ${status}`),
    });
    const camera = openPermission("camera");
    await camera.request();
    await camera.tap("Open Settings");
    await phone.returnFromSettings();
    await camera.tap("Not Now");

    expect(events.filter((event) => !event.startsWith("statusChanged"))).toEqual([
      "blockedPromptShown camera blocked",
      "settingsOpened camera blocked",
      "blockedPromptDismissed camera blocked",
    ]);
  });

  it("ends with false when the app's own prompt function throws, and can ask again", async () => {
    const rejections = catchRejections();
    configurePermissions({
      prePrompt: () => {
        throw new Error("There are no texts for this permission");
      },
    });
    const camera = openPermission("camera");
    expect((await camera.request()).value).toBe(false);
    expect(phone.dialogs).toEqual([]);

    configurePermissions({ prePrompt: () => prePrompt });
    await camera.request();
    expect(camera.texts()).toEqual(PRE_PROMPT[os]);
    rejections.restore();
    expect(rejections.errors).toEqual([new Error("There are no texts for this permission")]);
  });
});

describe.each(IPHONES)("a refusal on %s with %s", (os, source) => {
  it("leads to Settings on the next request", async () => {
    const phone = new Phone(os, source);
    const camera = openPermission("camera", withPrePrompt);
    await camera.request();
    await camera.tap("Continue");
    await phone.refuse();
    expect(camera.current.status).toBe("blocked");

    await camera.request();
    expect(camera.texts()).toEqual(BLOCKED_PROMPT.ios);
  });

  it("without a dialog leads to Settings at once: background location after Allow Once", async () => {
    const phone = new Phone(os, source);
    const background = openPermission("backgroundLocation");
    const answer = await background.request();
    await phone.answer("once");
    await pass(2_000);

    expect(phone.dialogs).toEqual(["location"]);
    expect(answer.value).toBe("none");
    expect(background.texts().slice(0, 2)).toEqual([
      "Background location access is off",
      'To use this feature, set Location to "Always" in Settings.',
    ]);
  });

  it("of tracking opens no prompt, now or later", async () => {
    const phone = new Phone(os, source);
    const tracking = openPermission("tracking");
    await tracking.request();
    await phone.refuse();
    expect((await tracking.request()).value).toBe(false);
    expect(tracking.texts()).toEqual([]);
  });
});

it("does not cover a dialog that opens after the answer: background location on iOS", async () => {
  const phone = new Phone("ios", "react-native-permissions");
  phone.openingMs = 700;
  const background = openPermission("backgroundLocation");
  const answer = await background.request();
  await phone.allow();
  await pass(700);
  expect(phone.openDialog).toBe("backgroundLocation");
  expect(background.texts()).toEqual([]);

  await phone.refuse();
  expect(answer.value).toBe(false);
  await pass(5_000);
  expect(background.texts()).toEqual([]);
});

describe.each(ANDROIDS)("a refusal on %s with %s", (os, source) => {
  let phone: Phone;

  beforeEach(() => {
    phone = new Phone(os, source);
  });

  it("leaves one more dialog, then only Settings", async () => {
    const camera = openPermission("camera");
    for (const count of [1, 2]) {
      const answer = await camera.request();
      await phone.refuse();
      expect(answer.value).toBe(false);
      expect(phone.dialogs).toHaveLength(count);
      expect(camera.texts()).toEqual([]);
    }
    expect(camera.current.status).toBe("blocked");

    await camera.request();
    expect(phone.requests).toHaveLength(2);
    expect(camera.texts()).toEqual(BLOCKED_PROMPT.android);
  });

  it("within a second is still a refusal, not a missing dialog", async () => {
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const camera = openPermission("camera");
    for (const status of ["denied", "blocked"]) {
      const answer = await camera.request();
      await phone.refuse(300);
      expect(answer.value).toBe(false);
      expect(camera.texts()).toEqual([]);
      expect(camera.current.status).toBe(status);
    }
    expect(types.filter((type) => type === "dialogAnswered")).toHaveLength(2);
    expect(output.all()).toEqual([]);

    await camera.request();
    expect(camera.texts()).toEqual(BLOCKED_PROMPT.android);
  });

  it("within a second ends the requests that wait", async () => {
    const [first, second] = [openPermission("camera"), openPermission("camera")];
    const answers: boolean[] = [];
    act(() => {
      for (const { current } of [first, second]) {
        void current.request().then((answer) => answers.push(answer));
      }
    });
    await phone.refuse(800);
    await settle();
    expect(answers).toEqual([false, false]);
    expect(phone.dialogs).toEqual(["camera"]);
  });

  it.each([300, 2_000])(
    "that is the second one, after %i ms, needs no prompt, although the first is from an earlier start",
    async (ms) => {
      phone.set("camera", "refused", 1);
      const camera = openPermission("camera");
      const answer = await camera.request();
      await phone.refuse(ms);
      expect(answer.value).toBe(false);
      expect(camera.texts()).toEqual([]);
      expect(camera.current.status).toBe("blocked");
    },
  );

  it("is forgotten after a change in Settings, so that a closed dialog is only closed", async () => {
    const camera = openPermission("camera");
    await camera.request();
    await phone.refuse();
    await phone.leaveAndReturn(() => phone.set("camera", "undetermined"));

    await camera.request();
    await phone.answer("closed");
    expect(camera.current.status).toBe("denied");
    const answer = await camera.request();
    expect(camera.texts()).toEqual([]);
    await phone.allow();
    expect(answer.value).toBe(true);
  });

  it("in the pre-prompt does not use up the dialog", async () => {
    const events: string[] = [];
    configurePermissions({ onEvent: ({ type, status }) => events.push(`${type} ${status}`) });
    const camera = openPermission("camera", withPrePrompt);
    for (const leave of [() => camera.tap("Not Now"), () => camera.pressBack()]) {
      const answer = await camera.request();
      expect(camera.texts()).toEqual(PRE_PROMPT.android);
      await leave();
      expect(answer.value).toBe(false);
      expect(camera.texts()).toEqual([]);
    }
    expect(phone.requests).toEqual([]);
    expect(events.slice(0, 2)).toEqual(["prePromptShown denied", "prePromptDismissed denied"]);
  });

  it("in the pre-prompt counts for everyone who waits", async () => {
    const [first, second] = [
      openPermission("camera", withPrePrompt),
      openPermission("camera", withPrePrompt),
    ];
    const answers = [await first.request(), await second.request()];
    await first.tap("Not Now");
    await pass(5_000);
    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(second.texts()).toEqual([]);
  });

  it("is not assumed when the user only closed the dialog", async () => {
    const camera = openPermission("camera", withPrePrompt);
    const closed = await camera.request();
    await camera.tap("Continue");
    await phone.answer("closed");
    expect(closed.value).toBe(false);
    expect(camera.texts()).toEqual([]);
    expect(camera.current.status).toBe("denied");

    const answer = await camera.request();
    expect(phone.dialogs).toEqual(["camera", "camera"]);
    await phone.allow();
    expect(answer.value).toBe(true);
  });

  it("is not assumed, however often the user closes the dialog", async () => {
    const camera = openPermission("camera");
    for (const _ of ["first", "second", "third"]) {
      const answer = await camera.request();
      await phone.answer("closed");
      expect(answer.value).toBe(false);
      expect(camera.texts()).toEqual([]);
      expect(camera.current.status).toBe("denied");
    }
    const answer = await camera.request();
    await phone.allow();
    expect(answer.value).toBe(true);
    expect(phone.dialogs).toHaveLength(4);
  });

  it.each([
    [900, 1],
    [1_400, 2],
    [1_900, 3],
  ])(
    "leads to Settings on a slow phone, too: an answer after %i ms, request %i",
    async (refusingMs, count) => {
      phone.set("camera", "refused");
      phone.refusingMs = refusingMs;
      const camera = openPermission("camera");
      for (let request = 1; request <= count; request += 1) {
        expect(camera.texts()).toEqual([]);
        await camera.request();
        await pass(3_000);
        expect(phone.requests).toHaveLength(request);
      }
      expect(camera.texts()).toEqual(BLOCKED_PROMPT.android);
    },
  );

  it("does not put the pre-prompt between two dialogs", async () => {
    const both = openPermission(["camera", "microphone"], withPrePrompt);
    await both.request();
    await both.tap("Continue");
    await phone.answer("closed");
    await settle();

    const answer = await both.request();
    expect(phone.dialogs).toEqual(["camera", "camera"]);
    await phone.allow();
    expect(both.texts()).toEqual([]);
    await phone.allow();
    expect(answer.value).toBe(true);
    expect(phone.dialogs).toEqual(["camera", "camera", "microphone"]);
  });

  it("from an earlier start of the app leads to Settings after the pre-prompt", async () => {
    phone.set("camera", "refused");
    const camera = openPermission("camera", withPrePrompt);
    await settle();
    expect(camera.current.status).toBe("denied");

    await camera.request();
    await camera.tap("Continue");
    expect(camera.texts()).toEqual(BLOCKED_PROMPT.android);
    expect(camera.current.status).toBe("blocked");
  });

  it("comes with a hint about the manifest when no dialog appeared", async () => {
    phone.set("camera", "refused");
    const camera = openPermission("camera");
    await camera.request();
    expect(output.warnings()).toHaveLength(1);
    expect(output.warnings()[0]).toContain("android.permission.CAMERA");
  });
});
