import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countAppStateListeners, resetHarness, setAppState } from "../../test/harness";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import { onReturnToForeground, seesAbsence, watchForeground, whenActive } from "./foreground";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  resetHarness();
  vi.useRealTimers();
});

describe("onReturnToForeground", () => {
  it("tells once per return how long the app was away", () => {
    const listener = vi.fn();
    onReturnToForeground(listener);
    setAppState("inactive");
    vi.advanceTimersByTime(300);
    setAppState("background");
    vi.advanceTimersByTime(700);
    setAppState("active");
    setAppState("active");
    expect(listener.mock.calls).toEqual([[1_000]]);
  });

  it("counts from now when the app is already away", () => {
    setAppState("background");
    const listener = vi.fn();
    onReturnToForeground(listener);
    vi.advanceTimersByTime(200);
    setAppState("active");
    expect(listener.mock.calls).toEqual([[200]]);
  });
});

describe("whenActive", () => {
  it("runs at once in an active app", () => {
    const run = vi.fn(async () => "done");
    void whenActive(run);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("waits for the next return, and runs once", async () => {
    setAppState("inactive");
    const run = vi.fn(async () => "done");
    const result = whenActive(run);
    expect(run).not.toHaveBeenCalled();
    setAppState("active");
    setAppState("background");
    setAppState("active");
    expect(await result).toBe("done");
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("seesAbsence", () => {
  const watchFor = (ms: number) => {
    const seen = { result: null as boolean | null };
    void seesAbsence(ms).then((result) => {
      seen.result = result;
    });
    return seen;
  };

  it("is over when the time has passed in the foreground", async () => {
    const seen = watchFor(1_000);
    await vi.advanceTimersByTimeAsync(999);
    expect(seen.result).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.result).toBe(false);
    expect(countAppStateListeners()).toBe(0);
  });

  it.each([true, false])("waits for the return (away from the start: %s)", async (isAway) => {
    if (isAway) setAppState("inactive");
    const seen = watchFor(1_000);
    await vi.advanceTimersByTimeAsync(500);
    if (!isAway) setAppState("inactive");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.result).toBeNull();

    setAppState("active");
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.result).toBe(true);
    expect(countAppStateListeners()).toBe(0);
  });
});

describe("watchForeground", () => {
  it("counts from the last return, and reports once", () => {
    const onQuiet = vi.fn();
    const watch = watchForeground(1_000, onQuiet);
    vi.advanceTimersByTime(900);
    setAppState("active");
    vi.advanceTimersByTime(900);
    expect(onQuiet).not.toHaveBeenCalled();
    expect(watch.wasAway()).toBe(false);
    vi.advanceTimersByTime(100);
    setAppState("active");
    vi.advanceTimersByTime(5_000);
    expect(onQuiet).toHaveBeenCalledTimes(1);
  });

  it("does not count while the app is away, and remembers the absence", () => {
    const onQuiet = vi.fn();
    const watch = watchForeground(1_000, onQuiet);
    setAppState("background");
    vi.advanceTimersByTime(5_000);
    expect(onQuiet).not.toHaveBeenCalled();
    expect(watch.wasAway()).toBe(true);
  });

  it("is quiet after its end", () => {
    const onQuiet = vi.fn();
    const watch = watchForeground(1_000, onQuiet);
    watch.stop();
    setAppState("active");
    vi.advanceTimersByTime(5_000);
    expect(onQuiet).not.toHaveBeenCalled();
  });
});
