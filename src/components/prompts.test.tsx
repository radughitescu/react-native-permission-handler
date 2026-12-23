import { type ReactElement, createElement, useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEngine,
  leaveAndReturn,
  render,
  resetHarness,
  run,
  settle,
  spyOnErrors,
  useAndroid,
} from "../../test/harness";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../engines/auto", async () => (await import("../../test/harness")).autoEngine);

import { DefaultBlockedPrompt } from "./default-blocked-prompt";
import { DefaultPrePrompt } from "./default-pre-prompt";
import { LimitedUpgradePrompt } from "./limited-upgrade-prompt";
import { PermissionGate, type PermissionGateProps } from "./permission-gate";

const copy = { title: "Camera", message: "Scan documents with the camera." };

function show(element: ReactElement) {
  const { root } = render(element);
  const buttons = () => root.findAllByType("TouchableOpacity");
  const label = (button: ReturnType<typeof buttons>[number]) =>
    button.findByType("Text").props.children;
  return {
    texts: (): string[] =>
      root
        .findAllByType("Text")
        .map((text: { props: { children: string } }) => text.props.children),
    labels: (): string[] => buttons().map(label),
    press: (name: string) =>
      run(() => {
        const target = buttons().find(
          (button: ReturnType<typeof buttons>[number]) => label(button) === name,
        );
        target?.props.onPress();
      }),
    pressBack: () => act(() => root.findByType("Modal").props.onRequestClose?.()),
    isModalVisible: (): boolean => root.findByType("Modal").props.visible,
    finishClosingModal: () => act(() => root.findByType("Modal").props.onDismiss?.()),
  };
}

let errors: ReturnType<typeof spyOnErrors>;

beforeEach(() => {
  errors = spyOnErrors();
});

afterEach(() => {
  resetHarness();
  errors.restore();
  vi.useRealTimers();
});

describe("DefaultPrePrompt", () => {
  const prompt = (props: Partial<Parameters<typeof DefaultPrePrompt>[0]> = {}) => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const screen = show(
      createElement(DefaultPrePrompt, { visible: true, ...copy, onConfirm, onCancel, ...props }),
    );
    return { ...screen, onConfirm, onCancel };
  };

  it("offers only the button that opens the system dialog on iOS", () => {
    expect(prompt().labels()).toEqual(["Continue"]);
    expect(prompt({ cancelLabel: "Maybe later" }).labels()).toEqual(["Continue"]);
  });

  it("offers a way out on iOS when cancelable is set", async () => {
    const screen = prompt({ cancelable: true });
    expect(screen.labels()).toEqual(["Continue", "Not Now"]);

    await screen.press("Not Now");

    expect(screen.onCancel).toHaveBeenCalledTimes(1);
  });

  it("offers a way out on Android, also through the back button", async () => {
    useAndroid();
    const screen = prompt({ cancelLabel: "No thanks" });
    expect(screen.labels()).toEqual(["Continue", "No thanks"]);

    screen.pressBack();
    expect(screen.onCancel).toHaveBeenCalledTimes(1);

    await screen.press("Continue");
    expect(screen.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ignores the back button when cancelable is false", () => {
    useAndroid();
    const screen = prompt({ cancelable: false });

    screen.pressBack();

    expect(screen.labels()).toEqual(["Continue"]);
    expect(screen.onCancel).not.toHaveBeenCalled();
  });
});

describe("the Android back button", () => {
  it("dismisses the blocked prompt", () => {
    const onDismiss = vi.fn();
    show(
      createElement(DefaultBlockedPrompt, {
        visible: true,
        ...copy,
        onOpenSettings: vi.fn(),
        onDismiss,
      }),
    ).pressBack();

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses the limited-access prompt", () => {
    const onDismiss = vi.fn();
    show(
      createElement(LimitedUpgradePrompt, {
        visible: true,
        ...copy,
        onUpgrade: vi.fn(),
        onDismiss,
      }),
    ).pressBack();

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("LimitedUpgradePrompt", () => {
  const prompt = () => {
    const onUpgrade = vi.fn();

    function Photos() {
      const [isAsking, setIsAsking] = useState(true);
      return createElement(
        "View" as never,
        null,
        createElement(LimitedUpgradePrompt, {
          visible: isAsking,
          ...copy,
          onUpgrade: () => {
            setIsAsking(false);
            onUpgrade();
          },
          onDismiss: () => setIsAsking(false),
        }),
        createElement(
          "TouchableOpacity" as never,
          { onPress: () => setIsAsking(true) } as never,
          createElement("Text" as never, null, "Manage photos"),
        ),
      );
    }

    return { ...show(createElement(Photos)), onUpgrade };
  };

  it("offers to extend the selection, not to allow full access", () => {
    expect(prompt().labels()).toEqual(["Select More", "Keep Current Selection", "Manage photos"]);
  });

  describe("on iOS, when time passes", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const wait = (ms: number) => run(() => vi.advanceTimersByTimeAsync(ms));

    it("runs onUpgrade even if the modal never reports that it has closed", async () => {
      const screen = prompt();
      await screen.press("Select More");
      await wait(1_500);
      expect(screen.onUpgrade).not.toHaveBeenCalled();

      await wait(500);

      expect(screen.onUpgrade).toHaveBeenCalledTimes(1);
    });

    it("runs the latest onUpgrade on time, however often its parent renders", async () => {
      const calls: number[] = [];
      let renderAgain = () => {};
      function Parent() {
        const [renders, setRenders] = useState(0);
        renderAgain = () => setRenders(renders + 1);
        return createElement(LimitedUpgradePrompt, {
          visible: true,
          ...copy,
          onUpgrade: () => calls.push(renders),
          onDismiss: vi.fn(),
        });
      }
      const screen = show(createElement(Parent));
      await screen.press("Select More");

      for (let second = 1; second <= 4; second += 1) {
        await wait(900);
        act(() => renderAgain());
        await wait(100);
      }

      expect(calls).toEqual([2]);
    });

    it("runs onUpgrade once when the modal has reported it", async () => {
      const onUpgrade = vi.fn();
      const screen = show(
        createElement(LimitedUpgradePrompt, {
          visible: true,
          ...copy,
          onUpgrade,
          onDismiss: vi.fn(),
        }),
      );
      await screen.press("Select More");
      screen.finishClosingModal();

      await wait(2_000);

      expect(onUpgrade).toHaveBeenCalledTimes(1);
    });
  });

  it("closes before it runs onUpgrade on iOS", async () => {
    const screen = prompt();

    await screen.press("Select More");
    expect(screen.isModalVisible()).toBe(false);
    expect(screen.onUpgrade).not.toHaveBeenCalled();

    screen.finishClosingModal();
    expect(screen.onUpgrade).toHaveBeenCalledTimes(1);
  });

  it("opens again after an upgrade", async () => {
    const screen = prompt();
    await screen.press("Select More");
    screen.finishClosingModal();

    await screen.press("Manage photos");
    expect(screen.isModalVisible()).toBe(true);

    await screen.press("Select More");
    screen.finishClosingModal();
    expect(screen.onUpgrade).toHaveBeenCalledTimes(2);
  });

  it("does not run onUpgrade after it was dismissed", async () => {
    const screen = prompt();

    await screen.press("Keep Current Selection");
    screen.finishClosingModal();

    expect(screen.isModalVisible()).toBe(false);
    expect(screen.onUpgrade).not.toHaveBeenCalled();
  });

  it("runs onUpgrade right away on Android", async () => {
    useAndroid();
    const screen = prompt();

    await screen.press("Select More");

    expect(screen.onUpgrade).toHaveBeenCalledTimes(1);
  });
});

describe("PermissionGate", () => {
  const gate = (props: Partial<PermissionGateProps>) =>
    show(
      createElement(
        PermissionGate,
        {
          permission: "camera",
          prePrompt: copy,
          blockedPrompt: { title: "Camera is off", message: "You can turn it on in Settings." },
          ...props,
        },
        createElement("Text" as never, null, "camera view"),
      ),
    );

  it("passes cancelable on to the pre-prompt", async () => {
    const screen = gate({ engine: createEngine(), prePrompt: { ...copy, cancelable: true } });
    await settle();

    expect(screen.labels()).toEqual(["Continue", "Not Now"]);
  });

  it("shows renderDenied after a refusal in the iOS dialog, and the Settings prompt on retry", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const screen = gate({
      engine,
      renderDenied: ({ check }) =>
        createElement(
          "TouchableOpacity" as never,
          { onPress: check } as never,
          createElement("Text" as never, null, "Scan a document"),
        ),
    });
    await settle();
    await screen.press("Continue");
    expect(screen.labels()).toEqual(["Scan a document"]);

    engine.check.mockResolvedValue("blocked");
    await screen.press("Scan a document");

    expect(screen.labels()).toEqual(["Open Settings", "Not Now"]);
  });

  it("shows the fallback after a refusal when there is no renderDenied", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const screen = gate({ engine, fallback: createElement("Text" as never, null, "no camera") });
    await settle();

    await screen.press("Continue");

    expect(screen.texts()).toEqual(["no camera"]);
  });

  it("follows changes made in Settings when recheckOnForeground is set", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const screen = gate({ engine, recheckOnForeground: true });
    await settle();
    expect(screen.texts()).toEqual(["camera view"]);

    engine.check.mockResolvedValue("blocked");
    await leaveAndReturn();

    expect(screen.labels()).toEqual(["Open Settings", "Not Now"]);
  });

  it("asks right away when skipPrePrompt is set", async () => {
    const engine = createEngine();
    const screen = gate({ engine, skipPrePrompt: true });
    await settle();

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(screen.texts()).toEqual(["camera view"]);
  });

  it("supports requestTimeout, onTimeout and debug", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.request.mockReturnValue(new Promise(() => {}));
    const onTimeout = vi.fn();
    const debug = vi.fn();
    const screen = gate({ engine, requestTimeout: 1_000, onTimeout, debug });
    await settle();
    await screen.press("Continue");

    await run(() => vi.advanceTimersByTimeAsync(1_000));

    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(screen.labels()).toEqual(["Open Settings", "Not Now"]);
    expect(debug).toHaveBeenCalledWith(
      "[permission-handler] camera: requesting → blockedPrompt (REQUEST_TIMEOUT)",
    );
  });
});
