import type { ReactTestInstance } from "react-test-renderer";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  reactNative,
  resetHarness,
  setAppState,
  spyOnConsole,
  useAndroid,
} from "../../test/harness";
import { Phone, pass } from "../../test/phone";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { openPermission, openScreen } from "../../test/screen";
import { contrast } from "../core/contrast";
import type { PromptKind } from "../core/prompt-texts";
import { configurePermissions, resetConfig } from "../flow/config";
import { forgetEverything } from "../flow/reset";
import { DefaultPrompt } from "./default-prompt";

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
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

function open(kind: PromptKind) {
  const confirm = vi.fn();
  const dismiss = vi.fn();
  const onNeverShown = vi.fn();
  const prompt = {
    title: "Title",
    message: "Message",
    confirmLabel: "Yes",
    dismissLabel: "No",
    permissions: ["camera"],
    confirm,
    dismiss,
  };
  const screen = openScreen(
    <DefaultPrompt kind={kind} prompt={prompt} onNeverShown={onNeverShown} />,
  );
  const find = (type: string) => screen.root.root.findAll((node) => String(node.type) === type);
  return { ...screen, find, confirm, dismiss, onNeverShown };
}

function styleOf(node: ReactTestInstance, pressed = false): Record<string, unknown> {
  const { style } = node.props;
  const resolved = typeof style === "function" ? style({ pressed }) : style;
  return Object.assign({}, ...[resolved].flat(3));
}

function colorOf(node: ReactTestInstance, name: "color" | "backgroundColor"): number {
  const color = reactNative.processColor(styleOf(node)[name]);
  if (typeof color !== "number") throw new Error(`No ${name}: ${JSON.stringify(styleOf(node))}`);
  return color;
}

function textNode(screen: ReturnType<typeof open>, text: string): ReactTestInstance {
  const node = screen.find("Text").find((each) => each.children.includes(text));
  if (!node) throw new Error(`No text says "${text}"`);
  return node;
}

function backgroundBehind(node: ReactTestInstance): number {
  for (let parent = node.parent; parent; parent = parent.parent) {
    const color = typeof parent.type === "string" && styleOf(parent).backgroundColor;
    if (color) return colorOf(parent, "backgroundColor");
  }
  throw new Error("No background");
}

describe("the default prompt", () => {
  it.each(["prePrompt", "blockedPrompt"] as const)(
    "offers both ways on Android: %s",
    async (kind) => {
      useAndroid();
      const screen = open(kind);
      expect(screen.texts()).toEqual(["Title", "Message", "Yes", "No"]);
      await screen.tap("Yes");
      expect(screen.confirm).toHaveBeenCalledTimes(1);
      await screen.tap("No");
      await screen.pressBack();
      expect(screen.dismiss).toHaveBeenCalledTimes(2);
    },
  );

  it("offers one way before the system dialog of iOS, both ways afterwards", () => {
    expect(open("prePrompt").texts()).toEqual(["Title", "Message", "Yes"]);
    expect(open("blockedPrompt").texts()).toEqual(["Title", "Message", "Yes", "No"]);
  });

  it.each(["light", "dark", null])("is readable in the color scheme %s", (scheme) => {
    reactNative.useColorScheme.mockReturnValue(scheme);
    const screen = open("blockedPrompt");
    for (const text of ["Title", "Message", "Yes", "No"]) {
      const node = textNode(screen, text);
      expect(contrast(colorOf(node, "color"), backgroundBehind(node)), text).toBeGreaterThan(4.5);
    }
  });

  it("follows the color scheme", () => {
    const cardIn = (scheme: string) => {
      reactNative.useColorScheme.mockReturnValue(scheme);
      return backgroundBehind(textNode(open("blockedPrompt"), "Title"));
    };
    expect(contrast(cardIn("light"), 0xffffffff)).toBeLessThan(1.2);
    expect(contrast(cardIn("dark"), 0xff000000)).toBeLessThan(1.4);
  });

  it.each(["#FFD400", "#7A1FA2"])("stays readable with the accent color %s", (accentColor) => {
    configurePermissions({ accentColor });
    const label = textNode(open("prePrompt"), "Yes");
    const background = backgroundBehind(label);
    expect(background).toBe(reactNative.processColor(accentColor));
    expect(contrast(colorOf(label, "color"), background)).toBeGreaterThan(4.5);
  });

  it("does not turn the phone", () => {
    const [modal] = open("prePrompt").find("Modal");
    expect(modal?.props.supportedOrientations).toEqual(
      expect.arrayContaining(["portrait", "portrait-upside-down", "landscape"]),
    );
  });

  it("can be used with a screen reader and with large text", () => {
    const screen = open("blockedPrompt");
    expect(textNode(screen, "Title").props.accessibilityRole).toBe("header");
    expect(screen.find("Pressable").map((node) => node.props.accessibilityRole)).toEqual([
      "button",
      "button",
    ]);
    expect(screen.find("View").some((node) => node.props.accessibilityViewIsModal)).toBe(true);
    const [scroll] = screen.find("ScrollView");
    expect(scroll?.findAll((node) => String(node.type) === "Text")).toHaveLength(2);
  });
});

describe("a modal that iOS does not show", () => {
  const modalOf = (screen: ReturnType<typeof open>) => screen.find("Modal")[0];
  const passMoments = async (count: number) => {
    for (let moment = 0; moment < count; moment += 1) await pass(500);
  };

  beforeEach(() => vi.stubEnv("NODE_ENV", "development"));

  it("is opened again after a second, three times in all", async () => {
    const screen = open("prePrompt");
    const seen = new Set<ReactTestInstance | undefined>();
    for (let second = 0; second < 3; second += 1) {
      const modal = modalOf(screen);
      seen.add(modal);
      await passMoments(1);
      expect(modalOf(screen) === modal).toBe(true);
      expect(screen.onNeverShown).not.toHaveBeenCalled();
      await passMoments(1);
    }
    expect(seen.size).toBe(3);
    expect(screen.onNeverShown).toHaveBeenCalledTimes(1);
    await passMoments(10);
    expect(screen.onNeverShown).toHaveBeenCalledTimes(1);
  });

  it.each(["onOrientationChange", "onShow"])("is left alone once iOS sends %s", async (event) => {
    const screen = open("prePrompt");
    await passMoments(1);
    const modal = modalOf(screen);
    await act(async () => modal?.props[event]());
    await passMoments(10);
    expect(modalOf(screen) === modal).toBe(true);
    expect(screen.onNeverShown).not.toHaveBeenCalled();
  });

  it("is left alone when JavaScript was busy while iOS showed it", async () => {
    const screen = open("prePrompt");
    const modal = modalOf(screen);
    await pass(5_000);
    await act(async () => modal?.props.onShow());
    await passMoments(10);
    expect(modalOf(screen) === modal).toBe(true);
    expect(screen.onNeverShown).not.toHaveBeenCalled();
  });

  it("is not given up while the app is in the background", async () => {
    const screen = open("prePrompt");
    await act(async () => setAppState("background"));
    await pass(60_000);
    expect(screen.onNeverShown).not.toHaveBeenCalled();
  });

  it.each(["android", "test"])("is no topic on Android and in tests: %s", async (place) => {
    if (place === "android") useAndroid();
    else vi.stubEnv("NODE_ENV", "test");
    const screen = open("prePrompt");
    await passMoments(10);
    expect(screen.onNeverShown).not.toHaveBeenCalled();
  });

  it("does not keep the flow waiting, however often the screen renders", async () => {
    const phone = new Phone("ios", "expo");
    const options = () => ({ prePrompt: { title: "Scan", message: "Why" } });
    const camera = openPermission("camera", options());
    const answer = await camera.request();
    for (let step = 0; step < 5; step += 1) {
      expect(phone.dialogs).toEqual([]);
      await pass(500);
      camera.update(options());
    }
    expect(phone.dialogs).toEqual(["camera"]);
    expect(output.errors()).toHaveLength(1);
    expect(output.errors()[0]).toMatch(/"camera".*#prompt-not-shown/s);
    await phone.allow();
    expect(answer.value).toBe(true);
  });
});

it("shows on both buttons that they are pressed", () => {
  useAndroid();
  const buttons = open("prePrompt").find("Pressable");
  expect(buttons).toHaveLength(2);
  for (const button of buttons) {
    expect(styleOf(button, true)).not.toEqual(styleOf(button));
    expect(styleOf(button, true)).toMatchObject({ opacity: expect.any(Number) });
    expect(styleOf(button).opacity).toBeUndefined();
  }
});
