import {
  type ReactNode,
  StrictMode,
  createElement,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  catchRejections,
  countAppStateListeners,
  hasActivity,
  mountInActivity,
  resetHarness,
  setAppState,
  spyOnConsole,
  useAndroid,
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
import { subscribeToStatuses } from "../flow/statuses";
import { usePermission } from "./use-permission";

const prePrompt = { title: "Scan codes", message: "The camera reads the code." };
const withPrePrompt: PermissionOptions = { prePrompt };

let output: ReturnType<typeof spyOnConsole>;
const nextImmediate = setImmediate;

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

describe.each(["ios", "android"] as const)("a dialog on %s whose component is gone", (os) => {
  beforeEach(() => {
    phone = new Phone(os, "react-native-permissions");
  });

  it("answers another component that needs the same permission", async () => {
    const [first, second] = [openPermission("camera"), openPermission("camera")];
    await first.request();
    const answer = await second.request();
    await first.unmount();
    await phone.refuse();
    await pass(5_000);

    expect(answer.value).toBe(false);
    expect(phone.dialogs).toEqual(["camera"]);
    expect(second.texts()).toEqual([]);
  });

  it("lets the next one ask when it is answered, not earlier", async () => {
    const first = openPermission("camera");
    const second = openPermission("microphone", withPrePrompt);
    await first.request();
    await second.request();
    await first.unmount();
    await pass(1_000);
    expect(second.texts()).toEqual([]);

    await phone.refuse();
    expect(second.texts()).toContain("Continue");
  });
});

describe("two names of one permission", () => {
  it.each([1_000, 8_000])("share the access that a picker gives after %i ms", async (ms) => {
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const photos = openPermission("photos");
    const videos = openPermission("videos", withPrePrompt);
    const answers = [await photos.request(), await videos.request()];
    await phone.openPickerFor(ms);
    await phone.closePicker();
    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
    expect(videos.current.status).toBe("limited");
    expect(types).not.toContain("prePromptShown");
  });

  it("share a refusal: photos and videos on iOS", async () => {
    const [photos, videos] = [openPermission("photos"), openPermission("videos", withPrePrompt)];
    const answers = [await photos.request(), await videos.request()];
    await phone.refuse();
    await pass(5_000);

    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(videos.texts()).toEqual([]);
  });

  it("share a refusal: location and bluetooth up to Android 11", async () => {
    phone = new Phone("android", "react-native-permissions");
    useAndroid(30);
    const [location, bluetooth] = [openPermission("location"), openPermission("bluetooth")];
    const answers = [await location.request(), await bluetooth.request()];
    await phone.refuse();
    await pass(5_000);

    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(phone.dialogs).toEqual(["location"]);
  });
});

describe("a list with photos", () => {
  it("goes on after a long look at the picker, also when a new status asks again", async () => {
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const both = openPermission(["photos", "camera"], withPrePrompt);
    const answer = await both.request();
    await both.tap("Continue");
    await phone.openPickerFor(8_000);
    const stop = subscribeToStatuses(() => void both.current.request());
    await phone.closePicker();
    stop();
    expect(types.filter((type) => type === "prePromptShown")).toHaveLength(1);
    expect(phone.openDialog).toBe("camera");
    await phone.allow();
    expect(answer.value).toBe(true);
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

  it.each([
    ["ios", 600],
    ["android", 0],
  ] as const)("show prompts in a row on %s after a pause of %i ms", async (os, pause) => {
    phone = new Phone(os, "react-native-permissions");
    const first = openPermission("camera", withPrePrompt);
    const second = openPermission("microphone", withPrePrompt);
    await first.request();
    await second.request();
    const [host] = first.root.root.findAll((node) => String(node.type) === "Modal");
    await act(async () => {
      host?.props.onRequestClose();
      await vi.advanceTimersByTimeAsync(pause > 0 ? pause - 1 : 0);
    });
    if (pause > 0) expect(second.texts()).toEqual([]);
    await pass(1);
    expect(second.texts()).toContain("Continue");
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
    const both = openPermission(["photos", "location"]);
    const camera = openPermission("camera", withPrePrompt);
    const answer = await both.request();
    await camera.request();
    await phone.openPickerFor(5_000);
    await settle();
    expect(camera.texts()).toContain("Continue");

    await phone.closePicker();
    expect(both.current.statuses.photos).toBe("limited");
    expect(phone.dialogs).toEqual(["photos"]);
    expect(answer.value).toBe("none");

    await camera.tap("Continue");
    await phone.allow();
    expect(phone.dialogs).toEqual(["photos", "camera", "location"]);
    await both.request();
    expect(phone.dialogs).toHaveLength(3);
    await phone.allow();
    expect(answer.value).toBe(true);
  });
});

describe("a component that waits for its turn", () => {
  it("learns at once that access has arrived", async () => {
    await openPermission("microphone", withPrePrompt).request();
    const location = openPermission("location");
    const answer = await location.request();
    await phone.leaveAndReturn(() => phone.set("location", "granted"));
    expect(answer.value).toBe(true);
    expect(phone.dialogs).toEqual([]);
  });
});

describe("a component that asks while the app is away", () => {
  it.each(["inactive", "background"] as const)("gets its dialog later: %s", async (state) => {
    const camera = openPermission("camera");
    await settle();
    act(() => setAppState(state));
    const answer = await camera.request();
    await pass(60_000);
    expect(phone.requests).toEqual([]);

    await act(async () => setAppState("active"));
    await phone.allow();
    expect(answer.value).toBe(true);
    expect(phone.dialogs).toEqual(["camera"]);
  });
});

describe("a component that goes away", () => {
  it("leaves only the listener for returns to the app", async () => {
    phone.set("photos", "limited");
    const photos = openPermission("photos");
    const camera = openPermission("camera");
    await settle();
    await act(async () => photos.current.requestMore());
    await camera.request();
    await phone.refuse();
    await photos.unmount();
    await camera.unmount();
    expect(countAppStateListeners()).toBe(1);
  });

  it("asks for nothing when the app comes back", async () => {
    const camera = openPermission("camera");
    await settle();
    act(() => setAppState("background"));
    const answer = await camera.request();
    await camera.unmount();
    await phone.returnFromSettings();
    expect(answer.value).toBe(false);
    expect(phone.dialogs).toEqual([]);
  });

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

  it("ends its wait at once", async () => {
    const first = openPermission("camera", withPrePrompt);
    const second = openPermission("microphone");
    await first.request();
    const answer = await second.request();
    expect(answer.value).toBe("none");
    await second.unmount();
    expect(answer.value).toBe(false);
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

  it("ends the flow when the hook turns it off", async () => {
    const camera = openPermission("camera", withPrePrompt);
    const answer = await camera.request();
    camera.update({});
    await settle();
    expect(answer.value).toBe(false);
    expect(camera.texts()).toEqual([]);
    expect(phone.dialogs).toEqual([]);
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
      prompt.dismissLabel &&
        createElement("Pressable", { onPress: prompt.dismiss }, prompt.dismissLabel),
    );
  }

  it("gets the texts, the permissions, and the two answers", async () => {
    phone = new Phone("android", "react-native-permissions");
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

  it("can be the look of every prompt, with one button before the dialog of iOS", async () => {
    configurePermissions({
      prePrompt: { render: renderCard },
      blockedPrompt: { render: renderCard },
    });
    const camera = openPermission("camera", withPrePrompt);
    await camera.request();
    expect(camera.texts()).toEqual(["Scan codes", "Continue"]);
    await camera.tap("Continue");
    await phone.refuse();
    await pass(1_000);

    await camera.request();
    expect(camera.texts()).toEqual(["Camera access is off", "Open Settings", "Not Now"]);
  });

  it("may go on in a layout effect, also when React renders at once", async () => {
    function GoOn({ confirm }: PromptProps) {
      useLayoutEffect(() => confirm());
      return null;
    }
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const camera = openPermission("camera", { prePrompt: { render: GoOn } });
    await settle();
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    const rejections = catchRejections();
    void camera.current.request();
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => nextImmediate(resolve));
      await vi.advanceTimersByTimeAsync(100);
    }
    rejections.restore();
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    expect(rejections.errors).toEqual([]);
    expect(phone.openDialog).toBe("camera");
    expect(types).toEqual(["prePromptShown", "prePromptConfirmed"]);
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

  it("opens Settings when the picker fails, and names the error", async () => {
    phone.set("contacts", "limited");
    const contacts = openPermission("contacts");
    await settle();
    vi.spyOn(phone.pickers, "push").mockImplementationOnce(() => {
      throw new Error("No picker");
    });
    await act(async () => contacts.current.requestMore());
    expect(phone.settingsVisits).toBe(1);
    expect(output.errors()[0]).toMatch(/"contacts".*#package-failed/s);
  });

  it("opens one picker for a double tap", async () => {
    phone.set("photos", "limited");
    phone.isSilent = true;
    const photos = openPermission("photos");
    await settle();
    const tap = () => act(async () => void photos.current.requestMore());
    await tap();
    await tap();
    await phone.deliverLostAnswers();
    await settle();
    expect(phone.pickers).toEqual(["photos"]);

    await tap();
    expect(phone.pickers).toEqual(["photos", "photos"]);
  });

  it("can open the picker again when the first one never answers", async () => {
    phone.set("photos", "limited");
    phone.isSilent = true;
    const photos = openPermission("photos");
    await settle();
    const tap = () => act(async () => void photos.current.requestMore());
    await tap();
    await pass(5_000);
    await tap();
    expect(phone.pickers).toEqual(["photos", "photos"]);

    await phone.deliverLostAnswers();
    await tap();
    expect(phone.pickers).toEqual(["photos", "photos", "photos"]);
  });

  it("opens one picker for photos and videos", async () => {
    phone.set("photos", "limited");
    const media = openPermission(["photos", "videos"]);
    await settle();
    await act(async () => media.current.requestMore());
    expect(phone.pickers).toEqual(["photos"]);
  });

  it.each([
    ["granted", "granted"],
    ["limited", "limited"],
    ["refused", "denied"],
  ] as const)("opens one dialog of Android for photos and videos: %s", async (choice, status) => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited");
    const media = openPermission(["photos", "videos"]);
    await settle();
    act(() => void media.current.requestMore());
    await phone.answer(choice);
    expect(phone.dialogs).toEqual(["photos"]);
    expect(media.current.statuses).toEqual({ photos: status, videos: status });
    expect(phone.settingsVisits).toBe(0);
  });

  it.each([
    ["ends a waiting request with a refusal", "refused", ["photos"], false],
    ["lets a waiting request go on with access", "granted", ["photos", "camera"], "none"],
  ] as const)("%s", async (_, choice, dialogs, result) => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited");
    const photos = openPermission("photos");
    const both = openPermission(["photos", "camera"]);
    await settle();
    act(() => void photos.current.requestMore());
    await settle();
    const answer = await both.request();
    await phone.answer(choice);
    await settle();
    expect(phone.dialogs).toEqual(dialogs);
    expect(answer.value).toBe(result);
  });

  it("opens nothing else after a refusal", async () => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited");
    phone.set("location", "limited");
    const both = openPermission(["photos", "location"]);
    await settle();
    act(() => void both.current.requestMore());
    await phone.refuse();
    expect(phone.dialogs).toEqual(["photos"]);
    expect(phone.openDialog).toBeNull();
    expect(phone.settingsVisits).toBe(0);
  });

  it.each([
    ["expo", "location"],
    ["expo", "contacts"],
    ["react-native-permissions", "location"],
    ["react-native-permissions", "contacts"],
  ] as const)(
    "opens only Settings on iOS for a list: photos and, with %s, %s",
    async (source, other) => {
      phone = new Phone("ios", source);
      phone.set("photos", "limited");
      phone.set(other, "limited");
      const both = openPermission(["photos", other]);
      await settle();
      await act(async () => both.current.requestMore());
      expect(phone.pickers).toEqual([]);
      expect(phone.settingsVisits).toBe(1);
    },
  );

  it("does not open Settings after a fast answer to the dialog of Android", async () => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited", 1);
    const photos = openPermission("photos");
    await settle();
    act(() => void photos.current.requestMore());
    await phone.answer("limited", 300);
    expect(phone.dialogs).toEqual(["photos"]);
    expect(phone.settingsVisits).toBe(0);
  });

  it("opens one dialog of Android after the other for a list", async () => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited");
    phone.set("location", "limited");
    const both = openPermission(["photos", "location"]);
    await settle();
    act(() => void both.current.requestMore());
    await phone.answer("limited");
    expect(phone.openDialog).toBe("location");
    await phone.allow();
    expect(phone.dialogs).toEqual(["photos", "location"]);
    expect(both.current.statuses).toEqual({ photos: "limited", location: "granted" });
    expect(phone.settingsVisits).toBe(0);
  });

  it.each([
    ["the next dialog", ["photos", "location"], 0],
    ["Settings", ["location", "photos"], 2],
  ] as const)("does not go on to %s for a component that is gone", async (_, names, refusals) => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("photos", "limited");
    phone.set("location", "limited", refusals);
    const both = openPermission(names);
    await settle();
    act(() => void both.current.requestMore());
    await settle();
    expect(phone.openDialog).toBe("photos");
    await both.unmount();
    await phone.answer("limited");
    expect(phone.dialogs).toEqual(["photos"]);
    expect(phone.settingsVisits).toBe(0);
  });

  it.each(["photos", "location"] as const)(
    "opens nothing for a component that is gone: %s",
    async (name) => {
      phone.set(name, "limited");
      const camera = openPermission("camera", withPrePrompt);
      const limited = openPermission(name);
      await camera.request();
      await act(async () => void limited.current.requestMore());
      await limited.unmount();
      await camera.pressBack();
      await pass(1_000);
      expect(phone.pickers).toEqual([]);
      expect(phone.settingsVisits).toBe(0);

      await camera.request();
      await camera.tap("Continue");
      expect(phone.openDialog).toBe("camera");
    },
  );

  it("does not hold up others while the picker is open", async () => {
    phone.set("photos", "limited");
    phone.isSilent = true;
    const photos = openPermission("photos");
    const camera = openPermission("camera");
    await settle();
    let isDone = false;
    act(() => {
      void photos.current.requestMore().then(() => {
        isDone = true;
      });
    });
    await settle();
    phone.isSilent = false;
    await camera.request();
    expect(phone.dialogs).toEqual([]);
    await pass(4_000);
    expect(phone.openDialog).toBe("camera");
    expect(isDone).toBe(false);

    await phone.deliverLostAnswers();
    expect(isDone).toBe(true);
  });

  it("ends when Android loses the answer", async () => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("location", "limited");
    const location = openPermission("location");
    await settle();
    const listenersBefore = countAppStateListeners();
    phone.isSilent = true;
    let isDone = false;
    act(() => {
      void location.current.requestMore().then(() => {
        isDone = true;
      });
    });
    await pass(4_500);
    expect(isDone).toBe(false);
    await pass(500);
    expect(isDone).toBe(true);
    expect(phone.settingsVisits).toBe(0);
    expect(countAppStateListeners()).toBe(listenersBefore);
  });

  it.each([
    ["opens Settings when Android shows no dialog any more", "limited", 1],
    ["is content when Android gives full access without a dialog", "granted", 0],
  ] as const)("%s", async (_, access, settingsVisits) => {
    phone = new Phone("android", "react-native-permissions");
    phone.set("location", "limited", 2);
    const location = openPermission("location");
    await settle();
    act(() => void location.current.requestMore());
    await pass(50);
    phone.set("location", access, 2);
    await settle();
    expect(phone.requests).toEqual(["location"]);
    expect(phone.dialogs).toEqual([]);
    expect(phone.settingsVisits).toBe(settingsVisits);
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
      request: vi.fn(async (): Promise<CheckedStatus> => {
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

  it("is requested once for two components, however long the user takes", async () => {
    const health = createHealth();
    let answerLate = () => {};
    health.request.mockImplementation(
      () =>
        new Promise((resolve) => {
          answerLate = () => {
            health.check.mockResolvedValue("granted");
            resolve("granted");
          };
        }),
    );
    const [first, second] = [openPermission(health), openPermission(health)];
    const camera = openPermission("camera", withPrePrompt);
    const answers = [await first.request(), await second.request()];
    await camera.request();
    await pass(60_000);
    expect(health.request).toHaveBeenCalledTimes(1);
    expect(camera.texts()).toContain("Continue");

    await act(async () => answerLate());
    await settle();
    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
    expect(health.request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the same permission", false],
    ["a list with it", true],
  ])("holds back the prompts of others while its dialog is open: %s", async (_, isList) => {
    let status: CheckedStatus = "denied";
    let refuse = () => {};
    const health = {
      name: "health",
      check: async () => status,
      request: () =>
        new Promise<CheckedStatus>((resolve) => {
          refuse = () => {
            status = "blocked";
            resolve(status);
          };
        }),
    } as const satisfies CustomPermission;
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const first = openPermission(health);
    const second = openPermission(isList ? ["camera", health] : health, withPrePrompt);
    const answers = [await first.request(), await second.request()];
    await pass(10_000);
    expect(second.texts()).toEqual([]);

    await act(async () => refuse());
    await settle();
    expect(answers.map((answer) => answer.value)).toEqual([false, false]);
    expect(types.filter((type) => type !== "statusChanged")).toEqual(["dialogAnswered"]);
  });

  it("ends for a component that goes away while it waits for the answer to another one", async () => {
    const health = createHealth();
    health.request.mockImplementation(() => new Promise(() => {}));
    const [first, second] = [openPermission(health), openPermission(health)];
    const answers = [await first.request(), await second.request()];
    await pass(6_000);
    await second.unmount();
    expect(answers.map((answer) => answer.value)).toEqual(["none", false]);
  });

  it("keeps the prompt of the one that waited, when access comes in another way", async () => {
    const types: string[] = [];
    configurePermissions({ onEvent: ({ type }) => types.push(type) });
    const health = createHealth();
    health.request.mockImplementation(() => new Promise(() => {}));
    const first = openPermission(health);
    const second = openPermission([health, "camera"], withPrePrompt);
    await first.request();
    await second.request();
    await pass(6_000);
    health.check.mockResolvedValue("granted");
    await phone.leaveAndReturn();
    await second.request();
    await second.tap("Continue");
    expect(phone.openDialog).toBe("camera");
    expect(types.filter((type) => type === "prePromptShown")).toHaveLength(1);
  });

  it("can be requested again by the one that waited, when there is no answer", async () => {
    const health = createHealth();
    health.request.mockImplementationOnce(() => new Promise(() => {}));
    const [first, second] = [openPermission(health), openPermission(health)];
    await first.request();
    const answers = [await second.request()];
    await pass(5_000);
    expect(health.request).toHaveBeenCalledTimes(1);

    answers.push(await second.request());
    expect(health.request).toHaveBeenCalledTimes(2);
    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
  });

  it("can be requested by the one that waited, also when the other one asked again meanwhile", async () => {
    const health = createHealth();
    for (const _ of ["first", "second"]) {
      health.request.mockImplementationOnce(() => new Promise(() => {}));
    }
    const [first, second] = [openPermission(health), openPermission(health)];
    await first.request();
    const answers = [await second.request()];
    await pass(5_000);
    await first.request();
    await pass(5_000);
    expect(health.request).toHaveBeenCalledTimes(2);

    answers.push(await second.request());
    expect(health.request).toHaveBeenCalledTimes(3);
    expect(answers.map((answer) => answer.value)).toEqual([true, true]);
  });

  it("can be requested again when everything was forgotten while it had no answer", async () => {
    const health = createHealth();
    health.request.mockImplementationOnce(() => new Promise(() => {}));
    const permission = openPermission(health);
    await permission.request();
    await pass(5_000);
    await act(async () => forgetEverything());
    const answer = await permission.request();
    expect(answer.value).toBe(true);
  });

  async function askTwice() {
    const health = createHealth();
    let refuse = () => {};
    let fail = () => {};
    health.request.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          refuse = () => resolve("denied");
          fail = () => reject(new Error("Broken"));
        }),
    );
    const permission = openPermission(health, withPrePrompt);
    await permission.request();
    await permission.tap("Continue");
    await pass(5_000);
    const answer = await permission.request();
    expect(permission.texts()).toContain("Continue");
    return { health, permission, answer, refuse: () => refuse(), fail: () => fail() };
  }

  it("keeps the prompt of a new attempt when an earlier one fails late", async () => {
    const { permission, answer, fail } = await askTwice();
    await act(async () => fail());
    await settle();
    await permission.tap("Continue");
    expect(answer.value).toBe(true);
  });

  it("ends a new attempt when an earlier one is refused late", async () => {
    const { health, permission, answer, refuse } = await askTwice();
    await act(async () => refuse());
    await settle();
    expect(permission.texts()).toEqual([]);
    expect(answer.value).toBe(false);
    expect(health.request).toHaveBeenCalledTimes(1);
  });

  it("ignores a late refusal of the earlier attempt, but not late access", async () => {
    const health = createHealth();
    const late: Array<(status: CheckedStatus) => void> = [];
    health.request.mockImplementation(() => new Promise((resolve) => late.push(resolve)));
    const permission = openPermission(health);
    const answers = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      answers.push(await permission.request());
      await pass(5_000);
    }
    expect(late).toHaveLength(3);

    await act(async () => late[0]?.("denied"));
    await settle();
    expect(answers.map((answer) => answer.value)).toEqual(["none", "none", "none"]);

    health.check.mockResolvedValue("granted");
    await act(async () => late[1]?.("granted"));
    await settle();
    expect(answers.map((answer) => answer.value)).toEqual([true, true, true]);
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
