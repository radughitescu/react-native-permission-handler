import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarness, spyOnConsole } from "../../test/harness";
import { Phone, settle } from "../../test/phone";
import { track } from "../../test/screen";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { checkPermission, requestPermission } from "./actions";
import { configurePermissions, resetConfig } from "./config";
import { createFlow } from "./flow";
import { forgetEverything } from "./reset";
import { subscribeToStatuses } from "./statuses";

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
  resetConfig();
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

describe("a flow whose component renders when access arrives", () => {
  it("does not speak of permissions that were never blocked", async () => {
    phone.set("location", "refused");
    const subjects = new Set<string>();
    configurePermissions({
      blockedPrompt(permissions) {
        subjects.add(permissions.join());
        return {};
      },
    });
    const names = ["location", "camera"] as const;
    const flow = createFlow(names, {});
    flow.slot.addHost({});
    flow.attach();
    const stop = subscribeToStatuses(() => queueMicrotask(() => flow.update(names, {})));
    void flow.request();
    await settle();
    await phone.leaveAndReturn(() => phone.set("location", "granted"));
    stop();
    expect(phone.openDialog).toBe("camera");
    expect([...subjects]).toEqual(["location"]);
  });
});

describe("requestPermission() without a component on the screen", () => {
  it.each(["expo", "react-native-permissions"] as const)(
    "notices that Settings brought the Android dialog back: %s",
    async (source) => {
      phone = new Phone("android", source);
      phone.set("location", "refused");
      const blocked = track(requestPermission("location"));
      await settle();
      expect(blocked.value).toBe(false);

      await phone.leaveAndReturn(() => phone.set("location", "undetermined"));
      const answer = track(requestPermission("location"));
      await settle();
      await phone.allow();
      expect(answer.value).toBe(true);
    },
  );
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
