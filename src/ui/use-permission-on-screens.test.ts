import { type ReactNode, StrictMode, createElement, useEffect, useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  catchRejections,
  hasActivity,
  mountInActivity,
  resetHarness,
  spyOnConsole,
  useWeb,
} from "../../test/harness";
import { Phone, pass, settle } from "../../test/phone";
import type {
  CheckedStatus,
  CustomPermission,
  ExpoPermission,
  Permission,
  PermissionOptions,
  PromptProps,
} from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { type Answer, openPermission, openScreen, track } from "../../test/screen";
import { configurePermissions, resetConfig } from "../flow/config";
import { forgetEverything } from "../flow/reset";
import { usePermission } from "./use-permission";

const prePrompt = { title: "Scan codes", message: "The camera reads the code." };
const withPrePrompt: PermissionOptions = { prePrompt };

let output: ReturnType<typeof spyOnConsole>;
let phone: Phone;

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
  phone = new Phone("ios", "react-native-permissions");
});

afterEach(async () => {
  resetHarness();
  await vi.advanceTimersByTimeAsync(0);
  forgetEverything();
  resetConfig();
  output.restore();
  vi.useRealTimers();
});

const Title = "Text";
const show = (text: string) => createElement(Title, null, text);

describe("two components that need the same permission", () => {
  it("share one dialog and its answer", async () => {
    const [first, second] = [openPermission("camera"), openPermission("camera")];
    const answers = [await first.request(), await second.request()];
    await phone.allow();
    await settle();

    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
    expect(phone.dialogs).toEqual(["camera"]);
    expect(second.current.status).toBe("granted");
  });

  it("share a refusal: no second prompt opens", async () => {
    const [first, second] = [openPermission("camera"), openPermission("camera", withPrePrompt)];
    const answers = [await first.request(), await second.request()];
    await phone.refuse();
    await pass(5_000);

    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(second.texts()).toEqual([]);
    expect(second.current.status).toBe("blocked");
  });

  it("share the dismissal of a prompt", async () => {
    phone.set("camera", "refused");
    const [first, second] = [openPermission("camera"), openPermission("camera")];
    const answers = [await first.request(), await second.request()];
    await first.tap("Not Now");
    await pass(5_000);

    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(second.texts()).toEqual([]);
  });
});

describe("two components that need different permissions", () => {
  it("ask one after the other, with a pause between their prompts", async () => {
    const first = openPermission("camera", withPrePrompt);
    const second = openPermission("microphone", withPrePrompt);
    const answers = [await first.request(), await second.request()];
    expect(second.texts()).toEqual([]);

    await first.tap("Continue");
    expect(second.texts()).toEqual([]);
    await phone.allow(0);
    await pass(600);
    expect(second.texts()).toContain("Continue");

    await second.tap("Continue");
    await phone.allow();
    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
  });

  it("go on when the one whose turn it is disappears", async () => {
    const first = openPermission("camera", withPrePrompt);
    const second = openPermission("microphone", withPrePrompt);
    const third = openPermission("location");
    const answers = [await first.request(), await second.request(), await third.request()];

    await second.unmount();
    await first.unmount();
    await pass(1_000);

    expect(phone.openDialog).toBe("location");
    await phone.allow();
    expect(answers.map((answer) => answer.value)).toEqual([false, false, true]);
  });

  it("are not held up by a dialog that is followed by a picker", async () => {
    const photos = openPermission("photos");
    const camera = openPermission("camera");
    const answer = await photos.request();
    await camera.request();
    await pass(5_000);
    expect(phone.dialogs).toEqual(["photos"]);
    expect(answer.value).toBe("none");
  });
});

describe("a component that goes away", () => {
  it("takes its prompt with it", async () => {
    const camera = openPermission("camera", withPrePrompt);
    const answer = await camera.request();
    await camera.unmount();
    expect(answer.value).toBe(false);
    expect(phone.dialogs).toEqual([]);
  });

  it("still gets the answer of an open dialog", async () => {
    const camera = openPermission("camera");
    const answer = await camera.request();
    await camera.unmount();
    await phone.allow();
    expect(answer.value).toBe(true);
  });

  it("asks for nothing more", async () => {
    const both = openPermission(["camera", "microphone"]);
    const answer = await both.request();
    await both.unmount();
    await phone.allow();
    expect(answer.value).toBe(false);
    expect(phone.dialogs).toEqual(["camera"]);
  });

  it("cannot ask later, but learns what is granted", async () => {
    const camera = openPermission("camera");
    const { request } = camera.current;
    await camera.unmount();
    const denied = track(request());
    await settle();
    expect(denied.value).toBe(false);
    expect(phone.dialogs).toEqual([]);

    phone.set("camera", "granted");
    const granted = track(request());
    await settle();
    expect(granted.value).toBe(true);
  });
});

describe("in StrictMode", () => {
  it("a request on mount opens one dialog and ends", async () => {
    let answer: Answer | undefined;
    function Screen() {
      const { request, prompt } = usePermission("camera", withPrePrompt);
      useEffect(() => {
        answer ??= track(request());
      }, [request]);
      return prompt;
    }
    const screen = openScreen(createElement(StrictMode, null, createElement(Screen)));
    await settle();
    await screen.tap("Continue");
    await phone.allow();

    expect(answer?.value).toBe(true);
    expect(phone.dialogs).toEqual(["camera"]);
  });
});

describe.skipIf(!hasActivity)("inside <Activity>", () => {
  it("closes its prompt when it is hidden, and works again when it is shown", async () => {
    let camera!: Permission<"camera">;
    function Screen() {
      camera = usePermission("camera", withPrePrompt);
      return camera.prompt;
    }
    const activity = mountInActivity(createElement(Screen));
    await settle();
    const answer = track(camera.request());
    await settle();
    activity.hide();
    await settle();
    expect(answer.value).toBe(false);

    phone.set("camera", "granted");
    activity.show();
    await settle();
    expect(camera.status).toBe("granted");
  });
});

describe("a changed permission", () => {
  it("ends the open flow and starts with the new one", async () => {
    const screen = openPermission<"camera" | "microphone">("camera", withPrePrompt);
    const answer = await screen.request();
    screen.update(withPrePrompt, "microphone");
    await settle();

    expect(answer.value).toBe(false);
    expect(screen.texts()).toEqual([]);
    expect(screen.current.statuses).toEqual({ microphone: "denied" });

    await pass(1_000);
    await screen.request();
    await screen.tap("Continue");
    expect(phone.openDialog).toBe("microphone");
  });

  it("keeps the flow when a list has the same names", async () => {
    const both = openPermission(["camera", "microphone"], withPrePrompt);
    await both.request();
    const { request } = both.current;
    both.update({ prePrompt: { ...prePrompt, title: "New title" } }, ["camera", "microphone"]);
    await settle();
    expect(both.current.request).toBe(request);
    expect(both.texts()[0]).toBe("New title");
  });
});

describe("the result", () => {
  it("stays the same object while nothing changes", async () => {
    const camera = openPermission("camera", { prePrompt: { ...prePrompt } });
    await settle();
    const before = camera.current;
    camera.update({ prePrompt: { ...prePrompt } });
    await settle();
    expect(camera.current).toBe(before);

    await phone.leaveAndReturn(() => phone.set("camera", "granted"));
    expect(camera.current).not.toBe(before);
    expect(camera.current.request).toBe(before.request);
    expect(camera.current.check).toBe(before.check);
  });

  it("may be a dependency of an effect: a refusal opens nothing else", async () => {
    let calls = 0;
    function Screen() {
      const camera = usePermission("camera");
      useEffect(() => {
        calls += 1;
        void camera.request();
      }, [camera]);
      return camera.prompt;
    }
    const screen = openScreen(createElement(Screen));
    await settle();
    await phone.refuse();
    await pass(10_000);

    expect(calls).toBeGreaterThan(1);
    expect(screen.texts()).toEqual([]);
    expect(phone.dialogs).toEqual(["camera"]);
  });
});

describe("a prompt that is not on the screen", () => {
  function WithoutPrompt({ onReady }: { onReady: (camera: Permission<"camera">) => void }) {
    onReady(usePermission("camera", withPrePrompt));
    return null;
  }

  async function requestWithoutPrompt() {
    let camera!: Permission<"camera">;
    const onReady = (result: Permission<"camera">) => {
      camera = result;
    };
    openScreen(createElement(WithoutPrompt, { onReady }));
    const answer = track(camera.request());
    await settle();
    return answer;
  }

  it("is reported, and the system dialog opens without it", async () => {
    const answer = await requestWithoutPrompt();
    expect(phone.dialogs).toEqual([]);
    await pass(600);

    expect(output.errors()).toHaveLength(1);
    expect(output.errors()[0]).toMatch(/"camera".*\{permission\.prompt\}.*#prompt-not-rendered/s);
    await phone.allow();
    expect(answer.value).toBe(true);
  });

  it("is reported, and a blocked permission gives false", async () => {
    phone.set("camera", "refused");
    const answer = await requestWithoutPrompt();
    await pass(1_000);
    expect(output.errors()).toHaveLength(1);
    expect(answer.value).toBe(false);
  });

  it("may appear a moment later", async () => {
    let camera!: Permission<"camera">;
    let open = () => {};
    function Screen() {
      const [isOpen, setIsOpen] = useState(false);
      camera = usePermission("camera", withPrePrompt);
      open = () => setIsOpen(true);
      return isOpen ? camera.prompt : null;
    }
    const screen = openScreen(createElement(Screen));
    void camera.request();
    await settle();
    await act(async () => open());
    await pass(5_000);

    expect(screen.texts()).toContain("Continue");
    expect(output.all()).toEqual([]);
  });

  it("ends the flow when it is removed", async () => {
    let camera!: Permission<"camera">;
    let close = () => {};
    function Screen() {
      const [isOpen, setIsOpen] = useState(true);
      camera = usePermission("camera", withPrePrompt);
      close = () => setIsOpen(false);
      return isOpen ? camera.prompt : null;
    }
    openScreen(createElement(Screen));
    const answer = track(camera.request());
    await settle();
    await act(async () => close());
    await settle();
    expect(answer.value).toBe(false);
    expect(output.all()).toEqual([]);
  });

  it("appears once when it is rendered twice", async () => {
    let camera!: Permission<"camera">;
    function Screen() {
      camera = usePermission("camera", withPrePrompt);
      return createElement("View", null, camera.prompt, camera.prompt);
    }
    const screen = openScreen(createElement(Screen));
    void camera.request();
    await settle();
    expect(screen.texts()).toEqual(["Scan codes", "The camera reads the code.", "Continue"]);
  });
});

describe("a prompt of the app", () => {
  const texts = { title: "Scan", message: "Why", confirmLabel: "Next", dismissLabel: "Later" };

  function renderCard(prompt: PromptProps) {
    return createElement(
      "View",
      null,
      show(prompt.title),
      createElement("Pressable", { onPress: prompt.confirm }, prompt.confirmLabel),
      createElement("Pressable", { onPress: prompt.dismiss }, prompt.dismissLabel),
    );
  }

  it("gets the texts, the permissions, and the two answers", async () => {
    const render = vi.fn(renderCard);
    const camera = openPermission("camera", { prePrompt: { ...texts, render } });
    const answer = await camera.request();
    expect(render).toHaveBeenLastCalledWith({
      ...texts,
      permissions: ["camera"],
      confirm: expect.any(Function),
      dismiss: expect.any(Function),
    });

    await camera.tap("Later");
    expect(answer.value).toBe(false);
    expect(camera.texts()).toEqual([]);
  });

  it("can be the look of every prompt, with the texts of the hook", async () => {
    configurePermissions({
      prePrompt: { render: renderCard },
      blockedPrompt: { render: renderCard },
    });
    const camera = openPermission("camera", withPrePrompt);
    await camera.request();
    expect(camera.texts()).toEqual(["Scan codes", "Continue", "Not Now"]);
    await camera.tap("Continue");
    await phone.refuse();
    await pass(1_000);

    await camera.request();
    expect(camera.texts()).toEqual(["Camera access is off", "Open Settings", "Not Now"]);
  });

  it("follows the state of the screen, and may use hooks", async () => {
    let setCount: (count: number) => void = () => {};
    let camera!: Permission<"camera">;
    function Screen() {
      const [count, set] = useState(1);
      setCount = set;
      camera = usePermission("camera", {
        prePrompt: {
          render: () => {
            const [initial] = useState(count);
            return show(`${count} of ${initial}`);
          },
        },
      });
      return camera.prompt;
    }
    const screen = openScreen(createElement(Screen));
    void camera.request();
    await settle();
    await act(async () => setCount(2));
    expect(screen.texts()).toEqual(["2 of 1"]);
  });

  it("is mounted again when the user asks again after a second", async () => {
    let mounts = 0;
    function Card() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return show("Card");
    }
    const camera = openPermission("camera", {
      prePrompt: { render: () => createElement(Card) },
    });
    const first = await camera.request();
    await camera.request();
    expect(mounts).toBe(1);

    await pass(1_000);
    const second = await camera.request();
    expect(mounts).toBe(2);
    expect([first.value, second.value]).toEqual(["none", "none"]);
  });

  it("makes room when the user asks for something else after a second", async () => {
    const camera = openPermission("camera", { prePrompt: { ...texts, render: renderCard } });
    const microphone = openPermission("microphone");
    const waiting = await camera.request();
    await microphone.request();
    expect(phone.dialogs).toEqual([]);

    await pass(1_000);
    await microphone.request();
    expect(waiting.value).toBe(false);
    expect(camera.texts()).toEqual([]);
    expect(phone.openDialog).toBe("microphone");
  });

  it("of the default kind keeps its place", async () => {
    const camera = openPermission("camera", withPrePrompt);
    const microphone = openPermission("microphone");
    const waiting = await camera.request();
    await pass(5_000);
    await microphone.request();
    expect(waiting.value).toBe("none");
    expect(phone.dialogs).toEqual([]);
  });
});

describe("the button of the pre-prompt", () => {
  it.each(["Allow", "OK"])("gives a hint on iOS when it says %s", async (confirmLabel) => {
    const camera = openPermission("camera", { prePrompt: { ...prePrompt, confirmLabel } });
    await camera.request();
    expect(output.warnings()).toHaveLength(1);
    expect(output.warnings()[0]).toMatch(new RegExp(`"${confirmLabel}".*#button-says-allow`, "s"));
  });

  it("may say anything on Android", async () => {
    phone = new Phone("android", "react-native-permissions");
    const options = { prePrompt: { ...prePrompt, confirmLabel: "Allow" } };
    await openPermission("camera", options).request();
    expect(output.all()).toEqual([]);
  });
});

describe("check()", () => {
  it("reads the status again and opens nothing", async () => {
    const camera = openPermission("camera", withPrePrompt);
    await settle();
    phone.set("camera", "granted");
    let status = "";
    await act(async () => {
      status = await camera.current.check();
    });
    expect(status).toBe("granted");
    expect(camera.current.status).toBe("granted");
    expect(camera.texts()).toEqual([]);
  });
});

describe("openSettings()", () => {
  it("opens Settings, and the status is fresh after it", async () => {
    phone.set("camera", "refused");
    const camera = openPermission("camera");
    await act(async () => camera.current.openSettings());
    expect(phone.settingsVisits).toBe(1);
    await phone.returnFromSettings(() => phone.set("camera", "granted"));
    expect(camera.current.status).toBe("granted");
  });

  it("names the error when it fails", async () => {
    const { reactNative } = await import("../../test/harness");
    reactNative.Linking.openSettings.mockRejectedValueOnce(new Error("No activity"));
    const camera = openPermission("camera");
    await act(async () => camera.current.openSettings());
    expect(output.errors()[0]).toMatch(/Settings.*#package-failed/s);
  });
});

describe("requestMore()", () => {
  it.each(["photos", "contacts"] as const)("opens the picker for limited %s", async (name) => {
    phone.set(name, "limited");
    const permission = openPermission(name);
    await settle();
    await act(async () => permission.current.requestMore());
    expect(phone.pickers).toEqual([name]);
    expect(phone.settingsVisits).toBe(0);
  });

  it("opens Settings where there is no picker", async () => {
    phone = new Phone("ios", "expo");
    phone.set("location", "limited");
    const location = openPermission("location");
    await settle();
    await act(async () => location.current.requestMore());
    expect(phone.settingsVisits).toBe(1);
  });

  it("asks for the precise location on Android", async () => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("location", "limited");
    const location = openPermission("location");
    await settle();
    expect(location.current.status).toBe("limited");

    act(() => void location.current.requestMore());
    await settle();
    expect(phone.openDialog).toBe("location");
    await phone.allow();
    expect(location.current.status).toBe("granted");
  });

  it.each(["granted", "undetermined"] as const)(
    "does nothing when access is %s",
    async (access) => {
      phone.set("photos", access);
      const photos = openPermission("photos");
      await settle();
      await act(async () => photos.current.requestMore());
      expect(phone.pickers).toEqual([]);
      expect(phone.requests).toEqual([]);
      expect(phone.settingsVisits).toBe(0);
    },
  );
});

describe("a permission of the app's own", () => {
  function createHealth() {
    let status: CheckedStatus = "denied";
    return {
      name: "health",
      check: vi.fn(async () => status),
      request: vi.fn(async () => {
        status = "granted";
        return status;
      }),
    } as const satisfies CustomPermission;
  }

  it("runs through the same flow", async () => {
    const health = createHealth();
    const permission = openPermission(health, withPrePrompt);
    const answer = await permission.request();
    expect(permission.current.statuses.health).toBe("denied");
    await permission.tap("Continue");
    expect(answer.value).toBe(true);
    expect(permission.current.status).toBe("granted");
  });

  it("may be a new object on every render: the latest one counts", async () => {
    const [first, second] = [createHealth(), createHealth()];
    const permission = openPermission<CustomPermission>(first);
    await settle();
    permission.update({}, second);
    await permission.request();
    expect(first.request).not.toHaveBeenCalled();
    expect(second.request).toHaveBeenCalledTimes(1);
  });

  it("may take its time", async () => {
    const slow = { ...createHealth(), request: () => new Promise<CheckedStatus>(() => {}) };
    const answer = await openPermission(slow).request();
    await pass(60_000);
    expect(answer.value).toBe("none");
    expect(output.all()).toEqual([]);
  });

  it("starts again for every caller when it does not answer", async () => {
    const health = createHealth();
    health.request.mockImplementationOnce(() => new Promise(() => {}));
    const permission = openPermission(health);
    const first = await permission.request();
    await pass(5_000);
    const second = await permission.request();
    expect([first.value, second.value]).toEqual([true, true]);
  });

  it("gives false, and no prompt, when its request fails", async () => {
    const health = createHealth();
    health.request.mockRejectedValueOnce(new Error("Not available"));
    const permission = openPermission(health);
    const answer = await permission.request();
    expect(answer.value).toBe(false);
    expect(permission.texts()).toEqual([]);
    expect(output.errors()[0]).toMatch(/"health".*#package-failed/s);
  });

  it("can be an Expo module", async () => {
    const response = { status: "undetermined", canAskAgain: true };
    const module = {
      getPermissionsAsync: vi.fn(async () => response),
      requestPermissionsAsync: vi.fn(async () => {
        response.status = "granted";
        return response;
      }),
    };
    const permission: ExpoPermission = { name: "brightness", expoModule: module };
    const brightness = openPermission(permission);
    expect((await brightness.request()).value).toBe(true);
    expect(brightness.current.statuses.brightness).toBe("granted");
  });
});

describe("on the web", () => {
  it("does not offer Settings", async () => {
    useWeb();
    const camera: CustomPermission = {
      name: "camera",
      check: async () => "blocked",
      request: async () => "blocked",
    };
    const permission = openPermission(camera);
    expect((await permission.request()).value).toBe(false);
    expect(permission.texts()).toEqual([]);
  });
});

it("an error in onEvent does not stop the flow", async () => {
  const rejections = catchRejections();
  configurePermissions({
    onEvent: () => {
      throw new Error("Analytics is down");
    },
  });
  const camera = openPermission("camera", withPrePrompt);
  const answer = await camera.request();
  await camera.tap("Continue");
  await phone.allow();
  expect(answer.value).toBe(true);
  rejections.restore();
});

it("shows prompts of the app only as children of the screen", async () => {
  const wrap = (child: ReactNode) => createElement("View", { testID: "screen" }, child);
  const camera = openPermission("camera", withPrePrompt, wrap);
  await camera.request();
  const [view] = camera.root.root.findAll((node) => node.props.testID === "screen");
  expect(view?.findAll((node) => String(node.type) === "Modal")).toHaveLength(1);
});
