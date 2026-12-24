import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactNative, resetHarness, spyOnConsole } from "../../test/harness";
import { pass, settle } from "../../test/phone";
import type { CheckedStatus, CustomPermission } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import { openPermission } from "../../test/screen";
import { resetConfig } from "../flow/config";
import { forgetEverything } from "../flow/reset";

const BLOCKED_PROMPT = [
  "Access is off",
  "To use this feature, turn on access in Settings.",
  "Open Settings",
  "Not Now",
];

class HealthModule {
  isAuthorized = false;
  wasRefused = false;
  #answer: ((isAuthorized: boolean) => void) | null = null;

  authorize(): Promise<boolean> {
    if (this.isAuthorized || this.wasRefused) return Promise.resolve(this.isAuthorized);
    return new Promise((resolve) => {
      this.#answer = resolve;
    });
  }

  async answer(isAuthorized: boolean) {
    await pass(2_000);
    this.isAuthorized = isAuthorized;
    this.wasRefused = !isAuthorized;
    this.#answer?.(isAuthorized);
    this.#answer = null;
    await settle();
  }
}

let health: HealthModule;
let permission: CustomPermission<"health">;
let output: ReturnType<typeof spyOnConsole>;

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
  health = new HealthModule();
  permission = {
    name: "health",
    check: async () => (health.isAuthorized ? "granted" : "denied"),
    request: async () => ((await health.authorize()) ? "granted" : "blocked"),
  };
});

afterEach(async () => {
  resetHarness();
  await vi.advanceTimersByTimeAsync(0);
  forgetEverything();
  resetConfig();
  output.restore();
  vi.useRealTimers();
});

describe.each(["ios", "android"])("a module that only says yes or no, on %s", (os) => {
  beforeEach(() => {
    reactNative.Platform.OS = os;
  });

  it("gives access", async () => {
    const screen = openPermission(permission);
    const answer = await screen.request();
    await health.answer(true);
    expect(answer.value).toBe(true);
    expect(screen.current.status).toBe("granted");
  });

  it("offers Settings at the next request after a refusal", async () => {
    const screen = openPermission(permission);
    const answer = await screen.request();
    await health.answer(false);
    expect(answer.value).toBe(false);
    expect(screen.texts()).toEqual([]);
    expect(screen.current.status).toBe("blocked");

    await screen.current.check();
    await settle();
    expect(screen.current.status).toBe("blocked");
    await screen.request();
    expect(screen.texts()).toEqual(BLOCKED_PROMPT);
  });

  it("asks again when access was given in Settings and taken away later", async () => {
    const screen = openPermission(permission);
    await screen.request();
    await health.answer(false);
    health.isAuthorized = true;
    await screen.current.check();
    await settle();
    expect(screen.current.status).toBe("granted");

    health.isAuthorized = false;
    await screen.current.check();
    await settle();
    expect(screen.current.status).toBe("denied");
  });

  it("is believed when it can tell that the dialog appears again", async () => {
    let status: CheckedStatus = "denied";
    const screen = openPermission({ ...permission, check: async () => status });
    await screen.request();
    await health.answer(false);
    status = "blocked";
    await screen.current.check();
    status = "denied";
    await screen.current.check();
    await settle();
    expect(screen.current.status).toBe("denied");
  });

  it("offers Settings at once when no dialog appears after a restart of the app", async () => {
    health.wasRefused = true;
    const screen = openPermission(permission);
    await screen.request();
    expect(screen.texts()).toEqual(BLOCKED_PROMPT);
  });
});
