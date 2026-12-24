import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type StepOverrides,
  countAppStateListeners,
  createStep,
  deferred,
  flush,
  resetHarness,
  setAppState,
  spyOnConsole,
  useAndroid,
} from "../../test/harness";
import type { SystemAnswer, SystemStep } from "../system/system";
import type { CheckedStatus, PermissionEvent } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import { forgetWarnings } from "../system/warn-once";
import { configurePermissions, resetConfig } from "./config";
import { countRefusals } from "./refusals";
import {
  checkSteps,
  conditionOfStep,
  forgetStatuses,
  learnAnswer,
  statusOfStep,
  subscribeToStatuses,
} from "./statuses";
import { type DialogResult, askSystem, openRequestFor } from "./system-dialog";

const LISTENER_FOR_RETURNS = 1;

let output: ReturnType<typeof spyOnConsole>;

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
});

afterEach(() => {
  resetConfig();
  forgetStatuses();
  forgetWarnings();
  resetHarness();
  output.restore();
  vi.useRealTimers();
});

function ask(step: SystemStep) {
  const onSilence = vi.fn();
  const asked = { result: "none" as DialogResult | null | "none", onSilence };
  void askSystem(step, onSilence).then((result) => {
    asked.result = result;
  });
  return asked;
}

function askWithAnswer(overrides: StepOverrides = {}) {
  const answer = deferred<SystemAnswer>();
  const step = createStep("camera", { request: vi.fn(() => answer.promise), ...overrides });
  const asked = ask(step);
  const reply = async (status: CheckedStatus, sawDialog?: boolean) => {
    answer.resolve(sawDialog === undefined ? { status } : { status, sawDialog });
    await flush();
  };
  return Object.assign(asked, { step, reply, fail: answer.reject });
}

describe("an answer with access", () => {
  it.each(["granted", "limited"] as const)("is passed on: %s", async (status) => {
    const asked = askWithAnswer();
    await asked.reply(status);
    expect(asked.result).toEqual({ status, sawDialog: true });
    expect(statusOfStep("camera")).toBe(status);
    expect(asked.step.check).not.toHaveBeenCalled();
  });
});

describe("an answer without access", () => {
  it.each(["denied", "blocked", "unavailable"] as const)(
    "is passed on when a fresh check agrees: %s",
    async (status) => {
      const asked = askWithAnswer();
      await asked.reply(status);
      expect(asked.result).toEqual({ status, sawDialog: true });
      expect(statusOfStep("camera")).toBe(status);
    },
  );

  it.each(["denied", "blocked", "unavailable"] as const)(
    "gives way to a fresh check that reports access: %s",
    async (status) => {
      const asked = askWithAnswer({ check: async () => "granted" });
      await asked.reply(status);
      expect(asked.result).toEqual({ status: "granted", sawDialog: true });
      expect(statusOfStep("camera")).toBe("granted");
    },
  );

  it("becomes known together with the refusal", async () => {
    const asked = askWithAnswer({ check: async () => "blocked" });
    const refusalsBefore = countRefusals([asked.step]);
    const seen: string[] = [];
    const stop = subscribeToStatuses(() => {
      seen.push(`${statusOfStep("camera")} ${countRefusals([asked.step]) - refusalsBefore}`);
    });
    await asked.reply("blocked");
    stop();
    expect(seen).toEqual(["blocked 1"]);
  });

  it("counts when the fresh check fails", async () => {
    const asked = askWithAnswer({ check: vi.fn().mockRejectedValue(new Error("Broken")) });
    await asked.reply("blocked");
    expect(asked.result).toEqual({ status: "blocked", sawDialog: true });
  });
});

describe("whether a dialog appeared", () => {
  it("follows from the status before, where a check tells everything", async () => {
    const asked = askWithAnswer({ dialogProof: "status" });
    await asked.reply("blocked");
    expect(asked.result).toMatchObject({ sawDialog: true });
  });

  it.each([
    [300, false],
    [999, false],
    [1_000, true],
    [8_000, true],
  ])("follows from the time on Android: %i ms, %s", async (ms, sawDialog) => {
    useAndroid();
    const asked = askWithAnswer({ dialogProof: "time" });
    setAppState("background");
    await vi.advanceTimersByTimeAsync(ms);
    setAppState("active");
    await asked.reply("blocked");
    expect(asked.result).toEqual({ status: "blocked", sawDialog });
    expect(conditionOfStep("camera")).toBe(sawDialog ? "doubtful" : "blocked");
  });

  describe("follows from the pause of the app where iOS can refuse in silence", () => {
    it("after an answer that took its time", async () => {
      const silent = askWithAnswer({ dialogProof: "absence" });
      await vi.advanceTimersByTimeAsync(1_500);
      await silent.reply("blocked");
      expect(silent.result).toMatchObject({ sawDialog: false });

      const seen = askWithAnswer({ dialogProof: "absence" });
      setAppState("inactive");
      await vi.advanceTimersByTimeAsync(300);
      setAppState("active");
      await seen.reply("blocked");
      expect(seen.result).toMatchObject({ sawDialog: true });
    });

    it("after an answer that comes before the dialog had time to open", async () => {
      const asked = askWithAnswer({ dialogProof: "absence" });
      await vi.advanceTimersByTimeAsync(250);
      await asked.reply("blocked");
      await vi.advanceTimersByTimeAsync(1_249);
      expect(asked.result).toBe("none");
      expect(statusOfStep("camera")).toBe("unknown");

      await vi.advanceTimersByTimeAsync(1);
      expect(asked.result).toEqual({ status: "blocked", sawDialog: false });
      expect(countAppStateListeners()).toBe(LISTENER_FOR_RETURNS);
    });

    it.each(["granted", "blocked"] as const)(
      "after a dialog that opens later than the answer: %s",
      async (status) => {
        const check = vi.fn(async (): Promise<CheckedStatus> => "blocked");
        const asked = askWithAnswer({ dialogProof: "absence", check });
        await vi.advanceTimersByTimeAsync(250);
        await asked.reply("blocked");
        await vi.advanceTimersByTimeAsync(500);
        setAppState("inactive");
        await vi.advanceTimersByTimeAsync(20_000);
        expect(asked.result).toBe("none");

        check.mockResolvedValue(status);
        setAppState("active");
        await flush();
        expect(asked.result).toEqual({ status, sawDialog: true });
        expect(countAppStateListeners()).toBe(LISTENER_FOR_RETURNS);
      },
    );

    it("not after access", async () => {
      const asked = askWithAnswer({ dialogProof: "absence" });
      await asked.reply("granted");
      expect(asked.result).toEqual({ status: "granted", sawDialog: false });
    });
  });

  it("can be part of the answer", async () => {
    const asked = askWithAnswer({ dialogProof: "status" });
    await asked.reply("blocked", false);
    expect(asked.result).toEqual({ status: "blocked", sawDialog: false });
  });
});

describe("an answer just before the limit", () => {
  it.each([true, false])("is not taken for silence (answered: %s)", async (isAnswered) => {
    const check = deferred<CheckedStatus>();
    const asked = askWithAnswer({ check: () => check.promise });
    await vi.advanceTimersByTimeAsync(4_900);
    if (isAnswered) await asked.reply("blocked");
    else asked.fail(new Error("Broken"));
    await vi.advanceTimersByTimeAsync(1_000);
    check.resolve("blocked");
    await flush();
    expect(asked.onSilence).not.toHaveBeenCalled();
    expect(asked.result).toEqual(isAnswered ? { status: "blocked", sawDialog: true } : null);
  });

  it("leaves nothing behind", async () => {
    const answered = askWithAnswer();
    await answered.reply("granted");
    useAndroid();
    ask(createStep("camera", { dialogProof: "time", request: () => new Promise(() => {}) }));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(countAppStateListeners()).toBe(LISTENER_FOR_RETURNS);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("an open request", () => {
  it("can be found until it ends", async () => {
    const first = askWithAnswer();
    const earlier = openRequestFor(first.step);
    expect(earlier).not.toBeNull();

    const second = askWithAnswer();
    const latest = openRequestFor(second.step);
    expect(latest).not.toBe(earlier);
    await first.reply("denied");
    expect(openRequestFor(second.step)).toBe(latest);
    await second.reply("denied");
    expect(openRequestFor(second.step)).toBeNull();
  });

  it("does not put a block of another permission in doubt", async () => {
    learnAnswer(createStep("location", { dialogProof: "time" }), "blocked", false);
    const asked = askWithAnswer({ dialogProof: "time" });
    setAppState("background");
    await vi.advanceTimersByTimeAsync(5_000);
    await asked.reply("granted");
    setAppState("active");
    await flush();
    expect(conditionOfStep("location")).toBe("blocked");
  });

  it("does not hide a visit to Settings when it never gets an answer", async () => {
    learnAnswer(createStep("location", { dialogProof: "time" }), "blocked", false);
    askWithAnswer({ mayTakeLong: true });
    await vi.advanceTimersByTimeAsync(5_000);
    setAppState("background");
    await vi.advanceTimersByTimeAsync(5_000);
    setAppState("active");
    await flush();
    expect(conditionOfStep("location")).toBe("doubtful");
  });
});

describe("a request that fails", () => {
  it("has no result, and names the error", async () => {
    const asked = askWithAnswer();
    const error = new Error("No activity");
    asked.fail(error);
    await flush();

    expect(asked.result).toBeNull();
    expect(output.errors()[0]).toMatch(/"camera".*#package-failed/s);
    expect(vi.mocked(console.error).mock.calls[0]?.[1]).toBe(error);
    expect(statusOfStep("camera")).toBe("denied");
  });

  it("counts as access when a fresh check reports it", async () => {
    const asked = askWithAnswer({ check: async () => "granted" });
    asked.fail(new Error("Broken"));
    await flush();
    expect(asked.result).toEqual({ status: "granted", sawDialog: true });
  });
});

describe("a silent system on Android", () => {
  const request = () => new Promise<never>(() => {});

  beforeEach(() => useAndroid());

  it("means that no dialog is left, when the app was never away", async () => {
    const asked = ask(createStep("camera", { dialogProof: "time", request }));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(asked.result).toBe("none");

    await vi.advanceTimersByTimeAsync(1);
    expect(asked.result).toEqual({ status: "blocked", sawDialog: false });
    expect(statusOfStep("camera")).toBe("blocked");
  });

  it("means a refusal, when the dialog is closed and a check finds no access", async () => {
    const asked = ask(createStep("camera", { dialogProof: "time", request }));
    setAppState("background");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.result).toBe("none");

    setAppState("active");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.result).toEqual({ status: "denied", sawDialog: true });
    expect(conditionOfStep("camera")).toBe("askable");
  });

  it.each([true, false])("means access, when a check finds it (away: %s)", async (isAway) => {
    const check = async (): Promise<CheckedStatus> => "granted";
    const asked = ask(createStep("camera", { dialogProof: "time", request, check }));
    if (isAway) {
      setAppState("background");
      setAppState("active");
    }
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.result).toEqual({ status: "granted", sawDialog: isAway });
  });
});

describe("a silent system on iOS", () => {
  it("is given up when the app stayed active, since no dialog is showing", async () => {
    const asked = askWithAnswer();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(asked.result).toEqual({ status: "denied", sawDialog: false });
    expect(output.errors()[0]).toMatch(/"camera".*Info\.plist.*#no-answer-on-ios/s);
  });

  it("means that no dialog is left, when a check reports the permission as blocked", async () => {
    const asked = askWithAnswer({ check: async () => "blocked" });
    await vi.advanceTimersByTimeAsync(5_000);

    expect(asked.result).toEqual({ status: "blocked", sawDialog: false });
    expect(output.all()).toEqual([]);
  });

  it("is not given up after a dialog, because a picker can follow it", async () => {
    const asked = askWithAnswer();
    setAppState("inactive");
    await vi.advanceTimersByTimeAsync(1_000);
    setAppState("active");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.result).toBe("none");
    expect(asked.onSilence).toHaveBeenCalledTimes(1);

    await asked.reply("limited");
    expect(asked.result).toEqual({ status: "limited", sawDialog: true });
    expect(output.all()).toEqual([]);
  });

  it("lets others go on after five seconds, not earlier", async () => {
    const asked = askWithAnswer();
    setAppState("inactive");
    setAppState("active");
    await vi.advanceTimersByTimeAsync(4_999);
    expect(asked.onSilence).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.onSilence).toHaveBeenCalledTimes(1);

    setAppState("inactive");
    setAppState("active");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked.onSilence).toHaveBeenCalledTimes(1);
  });
});

describe("a request that shows an interface of its own", () => {
  it("is not given up while the app stays active", async () => {
    const asked = askWithAnswer({ mayTakeLong: true });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.result).toBe("none");
    expect(asked.onSilence).toHaveBeenCalledTimes(1);

    await asked.reply("granted");
    expect(asked.result).toEqual({ status: "granted", sawDialog: true });
    expect(output.all()).toEqual([]);
  });
});

describe("an answer that comes after the end", () => {
  it.each([
    ["granted", "granted"],
    ["blocked", "denied"],
  ] as const)("is checked again: %s", async (status, expected) => {
    const check = vi.fn(async (): Promise<CheckedStatus> => "denied");
    const asked = askWithAnswer({ check });
    await vi.advanceTimersByTimeAsync(5_000);
    check.mockResolvedValue(status === "granted" ? "granted" : "denied");

    await asked.reply(status);

    expect(statusOfStep("camera")).toBe(expected);
  });
});

describe("the hint about the manifest of Android", () => {
  const silent = {
    dialogProof: "time",
    manifestNames: ["android.permission.CAMERA"],
    request: async (): Promise<SystemAnswer> => ({ status: "blocked" }),
  } as const;

  beforeEach(() => useAndroid());

  it.each(["blocked", "denied"] as const)(
    "is given when the first request of the session shows no dialog: %s",
    async (status) => {
      ask(createStep("camera", { ...silent, request: async () => ({ status }) }));
      await flush();
      expect(output.warnings()).toHaveLength(1);
      expect(output.warnings()[0]).toMatch(
        /"camera".*android\.permission\.CAMERA.*#no-dialog-on-android/s,
      );
    },
  );

  it("is not given for what the phone lacks", async () => {
    ask(createStep("camera", { ...silent, request: async () => ({ status: "unavailable" }) }));
    await flush();
    expect(output.warnings()).toEqual([]);
  });

  it("is not given after a refusal", async () => {
    const step = createStep("camera", silent);
    const refused = createStep("camera", {
      ...silent,
      request: async () => ({ status: "denied", sawDialog: true }),
    });
    ask(refused);
    await flush();
    ask(step);
    await flush();
    expect(output.warnings()).toEqual([]);
  });

  it("is not given when the user closes the dialog", async () => {
    const asked = askWithAnswer({ ...silent, request: undefined });
    await vi.advanceTimersByTimeAsync(2_000);
    await asked.reply("blocked");
    expect(output.warnings()).toEqual([]);
  });

  it("is not given for permissions that are not in the manifest", async () => {
    ask(createStep("own:health", { ...silent, manifestNames: [] }));
    await flush();
    expect(output.warnings()).toEqual([]);
  });
});

describe("the event dialogAnswered", () => {
  let events: PermissionEvent[];

  beforeEach(() => {
    events = [];
    configurePermissions({
      onEvent: (event) => {
        if (event.type === "dialogAnswered") events.push(event);
      },
    });
  });

  it.each(["granted", "limited", "denied", "blocked"] as const)(
    "tells what the user chose: %s",
    async (status) => {
      const asked = askWithAnswer();
      await asked.reply(status);
      expect(events).toEqual([{ type: "dialogAnswered", permissions: ["camera"], status }]);
    },
  );

  it.each(["granted", "blocked"] as const)(
    "stays away when there was no dialog: %s",
    async (status) => {
      useAndroid();
      const asked = askWithAnswer({ dialogProof: "time" });
      await vi.advanceTimersByTimeAsync(200);
      await asked.reply(status);
      expect(asked.result).toEqual({ status, sawDialog: false });
      expect(events).toEqual([]);
    },
  );

  it("says denied on Android until no dialog can appear any more", async () => {
    useAndroid();
    const seen: string[] = [];
    for (const answer of ["blocked", "blocked", "denied", "blocked"] as const) {
      const asked = askWithAnswer({ dialogProof: "time" });
      await vi.advanceTimersByTimeAsync(2_000);
      await asked.reply(answer);
      seen.push(statusOfStep("camera"));
    }
    expect(seen).toEqual(["denied", "denied", "denied", "blocked"]);
    expect(events.map((event) => event.status)).toEqual(seen);
  });

  it("comes with the status that a fresh check finds", async () => {
    const asked = askWithAnswer({ check: async () => "granted" });
    await asked.reply("denied");
    expect(events).toEqual([
      { type: "dialogAnswered", permissions: ["camera"], status: "granted" },
    ]);
  });
});

it("a check that started before the answer does not overwrite it", async () => {
  const slow = deferred<CheckedStatus>();
  const asked = askWithAnswer({ check: () => slow.promise });
  const checked = checkSteps([asked.step]);
  await asked.reply("granted");
  slow.resolve("denied");
  await checked;
  expect(statusOfStep("camera")).toBe("granted");
});
