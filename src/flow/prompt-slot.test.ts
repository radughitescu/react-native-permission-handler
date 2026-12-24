import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush, resetHarness, useAndroid } from "../../test/harness";
import type { PromptKind } from "../core/prompt-texts";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import {
  type PromptOutcome,
  createPromptSlot,
  forgetPause,
  pauseBeforePrompt,
} from "./prompt-slot";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  forgetPause();
  resetHarness();
  vi.useRealTimers();
});

const content = {
  title: "Title",
  message: "Message",
  confirmLabel: "Yes",
  dismissLabel: "No",
  permissions: ["camera"],
};

function createSlot() {
  const slot = createPromptSlot();
  const host = {};
  const open = (kind: PromptKind = "prePrompt", isCustom = false) => {
    const handlers = { onShown: vi.fn(), onConfirm: vi.fn(), onMissingHost: vi.fn() };
    const render = isCustom ? () => null : undefined;
    const opened = slot.open({ kind, prompt: { ...content, render }, ...handlers });
    const prompt = { ...handlers, close: opened.close, outcome: "none" as PromptOutcome | "none" };
    void opened.outcome.then((outcome) => {
      prompt.outcome = outcome;
    });
    return prompt;
  };
  return { slot, host, open, view: (viewer: object = host) => slot.readFor(viewer) };
}

describe("a prompt", () => {
  it("ends with the first answer, and later ones do nothing", async () => {
    const { slot, host, open, view } = createSlot();
    slot.addHost(host);
    const prompt = open();
    const shown = view();
    shown?.dismiss();
    shown?.confirm();
    shown?.skip();
    await flush();
    expect(prompt.outcome).toBe("dismissed");
    expect(prompt.onConfirm).not.toHaveBeenCalled();
    expect(view()).toBeNull();
  });

  it("ends with its button, when the button has nothing else to do", async () => {
    const { slot, host } = createSlot();
    slot.addHost(host);
    const events = vi.fn();
    const opened = slot.open({
      kind: "prePrompt",
      prompt: content,
      onShown: () => events("shown"),
      onMissingHost: () => events("missing"),
    });
    slot.readFor(host)?.confirm();
    expect(await opened.outcome).toBe("confirmed");
    expect(slot.readFor(host)).toBeNull();
    expect(events.mock.calls).toEqual([["shown"]]);
  });

  it("makes room for the next one, which only its owner can close", async () => {
    const { slot, host, open, view } = createSlot();
    slot.addHost(host);
    const first = open();
    const second = open("blockedPrompt");
    await flush();
    expect(first.outcome).toBe("gone");

    first.close("dismissed");
    await flush();
    expect(view()?.kind).toBe("blockedPrompt");
    expect(second.outcome).toBe("none");

    second.close("dismissed");
    await flush();
    expect(second.outcome).toBe("dismissed");
  });

  it("gets new content, or closes when there is none", async () => {
    const { slot, host, open, view } = createSlot();
    slot.addHost(host);
    const prompt = open();
    slot.redraw((kind) => ({ ...content, title: kind }));
    expect(view()?.prompt.title).toBe("prePrompt");
    slot.redraw(() => null);
    await flush();
    expect(view()).toBeNull();
    expect(prompt.outcome).toBe("gone");
  });

  it("moves to the next host when the first one goes", async () => {
    const { slot, host, open, view } = createSlot();
    const other = {};
    const remove = slot.addHost(host);
    slot.addHost(other);
    const prompt = open();
    expect(view()?.kind).toBe("prePrompt");
    expect(view(other)).toBeNull();

    const listener = vi.fn();
    slot.subscribe(listener);
    remove();
    await flush();
    expect(listener).toHaveBeenCalled();
    expect(view(other)?.kind).toBe("prePrompt");
    expect(prompt.outcome).toBe("none");
  });

  it("is ignored when it is custom and has been open for a second", () => {
    const { slot, host, open } = createSlot();
    slot.addHost(host);
    expect(slot.isIgnored()).toBe(false);
    open("prePrompt", true);
    vi.advanceTimersByTime(999);
    expect(slot.isIgnored()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(slot.isIgnored()).toBe(true);
    open("prePrompt", false);
    vi.advanceTimersByTime(5_000);
    expect(slot.isIgnored()).toBe(false);
  });

  it("is not ignored before it has been on the screen for a second", () => {
    const { slot, host, open } = createSlot();
    open("prePrompt", true);
    vi.advanceTimersByTime(900);
    slot.addHost(host);
    vi.advanceTimersByTime(900);
    expect(slot.isIgnored()).toBe(false);
    vi.advanceTimersByTime(100);
    expect(slot.isIgnored()).toBe(true);
  });
});

describe("the pause between two prompts", () => {
  it("lasts 600 ms on iOS after a prompt that was on the screen", async () => {
    const { slot, host, open } = createSlot();
    open().close();
    expect(pauseBeforePrompt()).toBeNull();

    slot.addHost(host);
    open().close();
    await vi.advanceTimersByTimeAsync(599);
    expect(pauseBeforePrompt()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(pauseBeforePrompt()).toBeNull();
  });

  it("starts again with every prompt", async () => {
    const { slot, host, open } = createSlot();
    slot.addHost(host);
    open().close();
    await vi.advanceTimersByTimeAsync(500);
    open().close();
    await vi.advanceTimersByTimeAsync(500);
    expect(pauseBeforePrompt()).not.toBeNull();
  });

  it("is not needed on Android", () => {
    useAndroid();
    const { slot, host, open } = createSlot();
    slot.addHost(host);
    open().close();
    expect(pauseBeforePrompt()).toBeNull();
  });
});
