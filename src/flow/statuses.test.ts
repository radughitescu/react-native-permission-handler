import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  catchRejections,
  countAppStateListeners,
  createStep,
  deferredStatus,
  flush,
  resetHarness,
  setAppState,
  spyOnConsole,
} from "../../test/harness";
import type { CheckedStatus, PermissionEvent } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import { forgetWarnings } from "../system/warn-once";
import { configurePermissions, resetConfig } from "./config";
import { announceDialog } from "./foreground";
import {
  checkSteps,
  conditionOfStep,
  forgetStatuses,
  learnAnswer,
  refreshStatuses,
  statusOfStep,
  subscribeToStatuses,
} from "./statuses";

let output: ReturnType<typeof spyOnConsole>;
const subscriptions: Array<() => void> = [];

function subscribe(listener: () => void) {
  const stop = subscribeToStatuses(listener);
  subscriptions.push(stop);
  return stop;
}

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
});

afterEach(() => {
  for (const stop of subscriptions.splice(0)) stop();
  forgetStatuses();
  forgetWarnings();
  resetConfig();
  resetHarness();
  output.restore();
  vi.useRealTimers();
});

describe("a check", () => {
  it("makes the status known to everyone", async () => {
    const listener = vi.fn();
    subscribe(listener);
    expect(statusOfStep("camera")).toBe("unknown");

    await checkSteps([createStep("camera", { check: async () => "granted" })]);

    expect(statusOfStep("camera")).toBe("granted");
    expect(conditionOfStep("camera")).toBe("granted");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("notifies nobody when nothing changed", async () => {
    const camera = createStep("camera");
    await checkSteps([camera]);
    const listener = vi.fn();
    subscribe(listener);

    await checkSteps([camera]);

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops notifying after the end of a subscription", async () => {
    const listener = vi.fn();
    subscribe(listener)();
    await checkSteps([createStep("camera")]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not prove a block on Android", async () => {
    await checkSteps([createStep("camera", { dialogProof: "time", check: async () => "blocked" })]);
    expect(statusOfStep("camera")).toBe("denied");
    expect(conditionOfStep("camera")).toBe("doubtful");
  });
});

describe("a check that answers without a promise", () => {
  it("is known at once", () => {
    void checkSteps([{ ...createStep("camera"), check: () => "granted" }]);
    expect(statusOfStep("camera")).toBe("granted");
  });

  it("may leave the status open", async () => {
    await checkSteps([{ ...createStep("camera"), check: () => "unknown" }]);
    expect(statusOfStep("camera")).toBe("unknown");
  });
});

describe("a check that fails", () => {
  it("counts as denied when nothing is known yet, and names the error", async () => {
    const error = new Error("No activity");
    const check = vi.fn().mockRejectedValue(error);

    await checkSteps([createStep("own:health", { check })]);

    expect(statusOfStep("own:health")).toBe("denied");
    expect(output.errors()).toHaveLength(1);
    expect(output.errors()[0]).toMatch(/"health".*#package-failed/s);
    expect(vi.mocked(console.error).mock.calls[0]?.[1]).toBe(error);
  });

  it("changes nothing when the status is known", async () => {
    const camera = createStep("camera", { check: vi.fn().mockResolvedValueOnce("granted") });
    await checkSteps([camera]);
    camera.check.mockRejectedValueOnce(new Error("Broken"));

    await checkSteps([camera]);

    expect(statusOfStep("camera")).toBe("granted");
  });

  it("is given up after five seconds of silence in the foreground", async () => {
    const check = () => new Promise<never>(() => {});
    const done = vi.fn();
    void checkSteps([createStep("camera", { check })]).then(done);

    await vi.advanceTimersByTimeAsync(4_000);
    setAppState("background");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).not.toHaveBeenCalled();

    setAppState("active");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).toHaveBeenCalled();
    expect(statusOfStep("camera")).toBe("denied");
    expect(output.errors()[0]).toMatch(/"camera"/);
  });

  it("still counts when it answers late", async () => {
    const answer = deferredStatus();
    void checkSteps([createStep("camera", { check: () => answer.promise })]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(statusOfStep("camera")).toBe("denied");

    answer.resolve("granted");
    await flush();

    expect(statusOfStep("camera")).toBe("granted");
  });
});

describe("two reports at once", () => {
  it("an answer is not overwritten by a check that started before it", async () => {
    const slow = deferredStatus();
    const camera = createStep("camera", { check: () => slow.promise });
    const checked = checkSteps([camera]);

    learnAnswer(camera, "granted", true);
    slow.resolve("denied");
    await checked;

    expect(statusOfStep("camera")).toBe("granted");
  });

  it("the check that started last wins", async () => {
    const [first, second] = [deferredStatus(), deferredStatus()];
    const check = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const camera = createStep("camera", { check });
    const checks = [checkSteps([camera]), checkSteps([camera])];

    second.resolve("granted");
    await flush();
    first.resolve("denied");
    await Promise.all(checks);

    expect(statusOfStep("camera")).toBe("granted");
  });
});

describe("refreshStatuses", () => {
  it("checks everything that is known, with the latest functions", async () => {
    await checkSteps([createStep("camera"), createStep("own:health")]);
    await checkSteps([createStep("own:health", { check: async () => "denied" })]);
    const health = createStep("own:health", { check: async () => "limited" });
    learnAnswer(health, "denied", true);

    await refreshStatuses();

    expect(statusOfStep("camera")).toBe("denied");
    expect(statusOfStep("own:health")).toBe("limited");
  });
});

describe("forgetStatuses", () => {
  it("also drops the checks that are still running", async () => {
    const slow = deferredStatus();
    const checked = checkSteps([createStep("camera", { check: () => slow.promise })]);

    forgetStatuses();
    slow.resolve("granted");
    await checked;

    expect(statusOfStep("camera")).toBe("unknown");
    expect(countAppStateListeners()).toBe(0);
  });
});

describe("forgetStatuses with a component on the screen", () => {
  it("tells it, and keeps listening to returns", async () => {
    const camera = createStep("camera", { check: async () => "granted" });
    await checkSteps([camera]);
    const seen: string[] = [];
    subscribe(() => seen.push(statusOfStep("camera")));

    resetHarness();
    forgetStatuses();
    expect(seen).toEqual(["unknown"]);

    learnAnswer(camera, "denied", true);
    setAppState("background");
    setAppState("active");
    await flush();
    expect(seen).toEqual(["unknown", "denied", "granted"]);
  });
});

describe("the return to the foreground", () => {
  it("refreshes everything, whether somebody listens or not", async () => {
    const camera = createStep("camera");
    await checkSteps([camera]);
    camera.check.mockResolvedValue("granted");

    setAppState("background");
    await flush();
    expect(statusOfStep("camera")).toBe("denied");
    setAppState("active");
    await flush();
    expect(statusOfStep("camera")).toBe("granted");

    subscribe(() => {})();
    camera.check.mockResolvedValue("denied");
    setAppState("background");
    setAppState("active");
    await flush();
    expect(statusOfStep("camera")).toBe("denied");
  });

  it("puts a block on Android in doubt", async () => {
    const camera = createStep("camera", { dialogProof: "time" });
    learnAnswer(camera, "blocked", false);
    subscribe(() => {});
    expect(conditionOfStep("camera")).toBe("blocked");

    setAppState("background");
    await vi.advanceTimersByTimeAsync(1_000);
    setAppState("active");
    await flush();

    expect(conditionOfStep("camera")).toBe("doubtful");
    expect(statusOfStep("camera")).toBe("blocked");
  });

  it("does not do that after a moment, as requests without a dialog cause one", async () => {
    const camera = createStep("camera", { dialogProof: "time" });
    learnAnswer(camera, "blocked", false);
    subscribe(() => {});

    setAppState("background");
    await vi.advanceTimersByTimeAsync(999);
    setAppState("active");
    await flush();

    expect(conditionOfStep("camera")).toBe("blocked");
  });

  it("does not do that after a dialog that the app has opened", async () => {
    const camera = createStep("camera", { dialogProof: "time" });
    learnAnswer(camera, "blocked", false);

    const close = announceDialog();
    setAppState("background");
    await vi.advanceTimersByTimeAsync(10_000);
    close();
    setAppState("active");
    await flush();

    expect(conditionOfStep("camera")).toBe("blocked");
  });

  it("tells listeners about the doubt once the fresh status is known", async () => {
    const check = vi.fn(async (): Promise<CheckedStatus> => "denied");
    const camera = createStep("camera", { dialogProof: "time", check });
    learnAnswer(camera, "blocked", false);
    const seen: string[] = [];
    subscribe(() => seen.push(`${conditionOfStep("camera")} after ${check.mock.calls.length}`));

    setAppState("background");
    await vi.advanceTimersByTimeAsync(5_000);
    setAppState("active");
    await flush();

    expect(seen).toEqual(["doubtful after 1"]);
  });
});

describe("the event statusChanged", () => {
  let events: PermissionEvent[];

  beforeEach(() => {
    events = [];
    configurePermissions({ onEvent: (event) => events.push(event) });
  });

  it("tells about changes, not about the first check", async () => {
    const camera = createStep("camera");
    await checkSteps([camera]);
    expect(events).toEqual([]);

    camera.check.mockResolvedValue("granted");
    await checkSteps([camera]);
    await checkSteps([camera]);

    expect(events).toEqual([{ type: "statusChanged", permissions: ["camera"], status: "granted" }]);
  });

  it("uses the name that the app gave its own permission", () => {
    const health = createStep("own:health");
    learnAnswer(health, "denied", false);
    learnAnswer(health, "granted", false);
    expect(events).toEqual([{ type: "statusChanged", permissions: ["health"], status: "granted" }]);
  });

  it("does not let an error of the app get in the way", async () => {
    const rejections = catchRejections();
    vi.useRealTimers();
    configurePermissions({
      onEvent: () => {
        throw new Error("Analytics is down");
      },
    });
    const camera = createStep("camera");

    learnAnswer(camera, "denied", false);
    learnAnswer(camera, "granted", false);
    expect(statusOfStep("camera")).toBe("granted");

    await new Promise((resolve) => setImmediate(resolve));
    rejections.restore();
    expect(rejections.errors).toEqual([new Error("Analytics is down")]);
  });
});
