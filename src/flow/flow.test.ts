import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarness, spyOnConsole } from "../../test/harness";
import { Phone, settle } from "../../test/phone";
import { track } from "../../test/screen";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { checkPermission, requestPermission } from "./actions";
import { createFlow } from "./flow";
import { forgetEverything } from "./reset";

let phone: Phone;
let output: ReturnType<typeof spyOnConsole>;

beforeEach(() => {
  vi.useFakeTimers();
  phone = new Phone("ios", "react-native-permissions");
  output = spyOnConsole();
});

afterEach(async () => {
  await settle();
  forgetEverything();
  resetHarness();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a flow without a component on the screen", () => {
  it("asks for nothing", async () => {
    const answer = track(createFlow(["camera"], {}).request());
    await settle();
    expect(answer.value).toBe(false);
    expect(phone.requests).toEqual([]);
  });
});

describe("a flow whose component goes", () => {
  it("closes its prompt, also when another component renders it", async () => {
    const prePrompt = { title: "Scan codes", message: "The camera reads the code." };
    const flow = createFlow(["camera"], { prePrompt });
    const host = {};
    flow.slot.addHost(host);
    const detach = flow.attach();
    const answer = track(flow.request());
    await settle();
    expect(flow.slot.readFor(host)?.kind).toBe("prePrompt");

    detach();
    await settle();
    expect(flow.slot.readFor(host)).toBeNull();
    expect(answer.value).toBe(false);
  });
});

describe("an empty list", () => {
  it("is never granted, and is named as a mistake once", async () => {
    const flow = createFlow([], {});
    flow.attach();
    expect(await flow.check()).toBe("unknown");
    expect(await flow.request()).toBe(false);
    expect(await checkPermission([])).toBe("unknown");
    expect(await requestPermission([])).toBe(false);
    expect(output.errors()).toHaveLength(1);
    expect(output.errors()[0]).toMatch(/empty.*#empty-list/s);
  });
});
