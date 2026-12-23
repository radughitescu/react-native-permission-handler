import { type ReactNode, StrictMode, createElement, useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  catchRejections,
  createEngine,
  deferred,
  hasActivity,
  leaveAndReturn,
  mountHook,
  mountInActivity,
  nextTask,
  render,
  resetHarness,
  run,
  setAppState,
  settle,
  spyOnErrors,
  useAndroid,
} from "../../test/harness";
import type { PermissionHandlerConfig, PermissionHandlerResult, PermissionStatus } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../engines/auto", async () => (await import("../../test/harness")).autoEngine);

import { PermissionGate } from "../components/permission-gate";
import { createTestingEngine } from "../engines/testing";
import { createPermissionFlow } from "./permission-flow";
import { subscribeToStatus } from "./shared-status";
import { usePermissionHandler } from "./use-permission-handler";

const prompts = {
  prePrompt: { title: "Camera", message: "Scan documents with the camera." },
  blockedPrompt: { title: "Camera is off", message: "You can turn it on in Settings." },
};

function mount(config: PermissionHandlerConfig, wrap?: (child: ReactNode) => ReactNode) {
  const hook = mountHook(usePermissionHandler, config, wrap);
  return Object.assign(hook, {
    seenStates: () => hook.results.map((result) => result.state),
    forgetStates: () => {
      hook.results.splice(0, hook.results.length - 1);
    },
  });
}

const inStrictMode = (child: ReactNode) => createElement(StrictMode, null, child);

function ask(hook: { current: PermissionHandlerResult }): Promise<PermissionStatus> {
  let answer!: Promise<PermissionStatus>;
  act(() => {
    answer = hook.current.request();
  });
  return answer;
}

let errors: ReturnType<typeof spyOnErrors>;

const reportedFailures = () => errors.containing("[react-native-permission-handler]");

beforeEach(() => {
  errors = spyOnErrors();
});

afterEach(() => {
  resetHarness();
  errors.restore();
  vi.useRealTimers();
});

describe("request()", () => {
  it("resolves with the final status", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValueOnce("denied").mockResolvedValueOnce("granted");
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();

    expect(await run(() => hook.current.request())).toBe("denied");
    expect(await run(() => hook.current.request())).toBe("granted");
  });

  it("applies the answer when no pre-prompt is showing", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const hook = mount({ permission: "camera", engine, autoCheck: false, onGrant });

    await run(() => hook.current.request());

    expect(hook.current.state).toBe("granted");
    expect(hook.current.nativeStatus).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("can be called again after a refusal", async () => {
    useAndroid();
    const engine = createEngine();
    engine.request.mockResolvedValueOnce("denied").mockResolvedValueOnce("granted");
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();

    await run(() => hook.current.request());
    expect(hook.current.state).toBe("denied");

    await run(() => hook.current.request());
    expect(hook.current.state).toBe("granted");
  });

  it("gives every caller the answer of the one open dialog", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();

    const answers = await run(() => {
      const calls = [hook.current.request(), hook.current.request()];
      answer.resolve("granted");
      return Promise.all(calls);
    });

    expect(answers).toEqual(["granted", "granted"]);
    expect(engine.request).toHaveBeenCalledTimes(1);
  });

  it("keeps showing granted while it asks again, then follows the answer", async () => {
    useAndroid();
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    engine.request.mockReturnValue(answer.promise);
    const onDeny = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onDeny });
    await settle();

    act(() => {
      void hook.current.request();
    });
    expect(hook.current.isGranted).toBe(true);

    await run(() => answer.resolve("denied"));
    expect(hook.current.state).toBe("denied");
    expect(onDeny).toHaveBeenCalledTimes(1);
  });

  it("ends in denied, without onDeny, when the engine fails", async () => {
    const engine = createEngine();
    engine.request.mockRejectedValue(new Error("native module missing"));
    const onDeny = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onDeny });
    await settle();

    expect(await run(() => hook.current.request())).toBe("denied");
    expect(hook.current.state).toBe("denied");
    expect(onDeny).not.toHaveBeenCalled();
    expect(reportedFailures()).toEqual([expect.stringMatching(/"camera".*request/)]);
  });
});

describe("a request whose answer got lost", () => {
  const noAnswer = () => new Promise<never>(() => {});
  const wait = (ms: number) => run(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers();
  });

  it.each([
    ["granted", "granted"],
    ["denied", "denied"],
    ["blocked", "blocked"],
  ] as const)(
    "is settled by a check after the dialog closed on Android (%s)",
    async (status, state) => {
      useAndroid(34);
      const engine = createEngine();
      engine.request.mockReturnValue(noAnswer());
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      const answer = hook.current.request();
      await setAppState("background");
      await wait(60_000);
      engine.check.mockResolvedValue(status);
      await setAppState("active");
      expect(hook.current.state).toBe("requesting");

      await wait(5_000);

      expect(hook.current.state).toBe(state);
      expect(await answer).toBe(status);
    },
  );

  it.each([
    ["while the dialog was open", false, 1],
    ["while the dialog was open", true, 1],
    ["after the dialog", false, 2],
    ["after the dialog", true, 2],
  ])(
    "gives way to access that the user gave in Settings %s (recheck: %s)",
    async (_when, recheckOnForeground, returns) => {
      useAndroid(36);
      const held = deferred<PermissionStatus>();
      const engine = createEngine();
      engine.request.mockReturnValue(held.promise);
      const hook = mount({ ...prompts, permission: "camera", engine, recheckOnForeground });
      await settle();
      const answer = ask(hook);
      for (let count = 1; count < returns; count += 1) await leaveAndReturn();
      await wait(1_000);
      engine.check.mockResolvedValue("granted");

      await leaveAndReturn();
      await run(() => held.resolve("blocked"));

      expect(await answer).toBe("granted");
      expect(hook.current.state).toBe("granted");
    },
  );

  it("does not hide access that another component got", async () => {
    const engine = createEngine();
    engine.request.mockReturnValueOnce(noAnswer()).mockResolvedValue("granted");
    const onGrant = vi.fn();
    const first = mount({ ...prompts, permission: "camera", engine, onGrant });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => {
      void first.current.request();
    });
    await wait(5_000);

    await run(() => second.current.request());

    expect(first.current.state).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("does not hide access that a check finds", async () => {
    const engine = createEngine();
    engine.request.mockReturnValue(noAnswer());
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => {
      void hook.current.request();
    });
    engine.check.mockResolvedValue("granted");

    expect(await run(() => hook.current.check())).toBe("granted");

    expect(hook.current.state).toBe("granted");
  });

  it("does not block a later request()", async () => {
    const engine = createEngine();
    engine.request.mockReturnValueOnce(noAnswer()).mockResolvedValue("granted");
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => {
      void hook.current.request();
    });
    await wait(5_000);

    expect(await run(() => hook.current.request())).toBe("granted");

    expect(engine.request).toHaveBeenCalledTimes(2);
    expect(hook.current.state).toBe("granted");
  });

  it("does not block a later check()", async () => {
    const engine = createEngine();
    engine.request.mockReturnValue(noAnswer());
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => {
      void hook.current.request();
    });
    await wait(5_000);

    await run(() => hook.current.check());

    expect(hook.current.state).toBe("prePrompt");
  });

  it("does not use up the time of a newer request", async () => {
    const engine = createEngine();
    engine.request.mockReturnValue(noAnswer());
    const onTimeout = vi.fn();
    const hook = mount({
      ...prompts,
      permission: "camera",
      engine,
      requestTimeout: 8_000,
      onTimeout,
    });
    await settle();
    void ask(hook);
    await wait(6_000);
    void ask(hook);

    await wait(7_999);
    expect(engine.request).toHaveBeenCalledTimes(2);
    expect(hook.current.state).toBe("requesting");
    expect(onTimeout).not.toHaveBeenCalled();

    await wait(1);
    expect(hook.current.state).toBe("blockedPrompt");
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("opens no prompt after a newer request was refused", async () => {
    const engine = createEngine();
    engine.request.mockReturnValueOnce(noAnswer()).mockResolvedValueOnce("blocked");
    const onBlock = vi.fn();
    const onTimeout = vi.fn();
    const hook = mount({
      ...prompts,
      permission: "camera",
      engine,
      requestTimeout: 10_000,
      onBlock,
      onTimeout,
    });
    await settle();
    void ask(hook);
    await wait(6_000);
    await run(() => hook.current.request());

    await wait(20_000);

    expect(hook.current.state).toBe("blocked");
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("ends for every caller with the answer to the newer request", async () => {
    const engine = createEngine();
    engine.request.mockReturnValueOnce(noAnswer()).mockResolvedValueOnce("blocked");
    const onBlock = vi.fn();
    const first = mount({ ...prompts, permission: "camera", engine, onBlock });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();
    const early = ask(first);
    await wait(5_000);

    expect(await run(() => second.current.request())).toBe("blocked");

    expect(await early).toBe("blocked");
    expect(first.current.state).toBe("blocked");
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it("does not take back access that a newer request got", async () => {
    const late = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValueOnce(late.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    void ask(hook);
    await wait(5_000);
    expect(await run(() => hook.current.request())).toBe("granted");

    await run(() => late.resolve("denied"));

    expect(hook.current.state).toBe("granted");
  });

  it("does not take back access that was given in Settings", async () => {
    const late = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(late.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    const other = mount({ ...prompts, permission: "camera", engine });
    await settle();
    void ask(hook);
    await wait(5_000);
    engine.check.mockResolvedValue("granted");
    await run(() => hook.current.openSettings());
    await leaveAndReturn();

    await run(() => late.resolve("blocked"));

    expect([hook.current.state, other.current.state]).toEqual(["granted", "granted"]);
  });

  it("still counts when the refusal arrives late", async () => {
    const late = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(late.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    const answer = ask(hook);
    await wait(5_000);

    await run(() => late.resolve("blocked"));

    expect(await answer).toBe("blocked");
    expect(hook.current.state).toBe("blocked");
  });

  it("opens no prompt in a component whose prompt was closed since", async () => {
    useAndroid(34);
    const engine = createEngine();
    engine.request.mockReturnValueOnce(noAnswer()).mockResolvedValue("blocked");
    const config = { ...prompts, permission: "camera", engine, autoCheck: false };
    const hook = mount(config);
    const other = mount(config);
    const answer = ask(hook);
    await wait(5_000);
    await run(() => hook.current.check());
    await run(() => hook.current.dismiss());
    expect(hook.current.state).toBe("denied");

    await run(() => other.current.request());

    expect(await answer).toBe("blocked");
    expect([hook.current.state, other.current.state]).toEqual(["denied", "blockedPrompt"]);
  });

  it("counts as failed when the dialog closed and no check works either", async () => {
    useAndroid(34);
    const engine = createEngine();
    engine.request.mockReturnValue(noAnswer());
    const onTimeout = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onTimeout });
    await settle();
    const answer = ask(hook);
    await setAppState("background");
    engine.check.mockRejectedValue(new Error("not ready"));
    await setAppState("active");

    await wait(5_000);

    expect(await answer).toBe("denied");
    expect(hook.current.state).toBe("denied");
    expect(onTimeout).not.toHaveBeenCalled();
    expect(reportedFailures()).toEqual([expect.stringMatching(/"camera".*request/)]);
  });
});

describe("onGrant", () => {
  it("runs once when access becomes known before the answer arrives", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant });
    await settle();
    act(() => {
      void hook.current.request();
    });
    engine.check.mockResolvedValue("granted");
    await run(() => hook.current.check());

    await run(() => answer.resolve("granted"));

    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("waits for the first check() or request() when autoCheck is off", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ permission: "microphone", engine, autoCheck: false, onGrant });
    const other = mount({ permission: "microphone", engine });
    await settle();
    await run(() => other.current.check());
    expect(hook.current.state).toBe("granted");
    expect(onGrant).not.toHaveBeenCalled();

    await run(() => hook.current.check());

    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("answers every request(), also when access already exists", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ permission: "camera", engine, autoCheck: false, onGrant });

    await run(() => hook.current.request());
    await run(() => hook.current.request());

    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("answers a request() that joins an open one after a check has found access", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant });
    await settle();
    void ask(hook);
    engine.check.mockResolvedValue("granted");
    await run(() => hook.current.check());
    expect(onGrant).toHaveBeenCalledTimes(1);

    void ask(hook);
    await run(() => answer.resolve("granted"));

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(onGrant).toHaveBeenCalledTimes(2);
  });
});

describe("a refusal in the system dialog", () => {
  it("rests in blocked on iOS, without another prompt", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const onBlock = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onBlock });
    await settle();

    expect(await run(() => hook.current.request())).toBe("blocked");

    expect(hook.current.state).toBe("blocked");
    expect(hook.current.isBlocked).toBe(true);
    expect(hook.seenStates()).not.toContain("blockedPrompt");
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it.each(["request", "check"] as const)(
    "shows the blocked prompt on the next %s()",
    async (action) => {
      const engine = createEngine();
      engine.request.mockResolvedValue("blocked");
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await run(() => hook.current.request());
      engine.check.mockResolvedValue("blocked");

      await run(() => hook.current[action]());

      expect(hook.current.state).toBe("blockedPrompt");
    },
  );

  it("is told apart from an old refusal when the status was unknown on iOS", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const fresh = mount({ ...prompts, permission: "camera", engine, autoCheck: false });
    await run(() => fresh.current.request());
    expect(fresh.current.state).toBe("blocked");

    const blockedEngine = createEngine();
    blockedEngine.check.mockResolvedValue("blocked");
    blockedEngine.request.mockResolvedValue("blocked");
    const old = mount({
      ...prompts,
      permission: "camera",
      engine: blockedEngine,
      autoCheck: false,
    });
    await run(() => old.current.request());
    expect(old.current.state).toBe("blockedPrompt");
  });

  it.each([
    [1_500, "blocked"],
    [100, "blockedPrompt"],
  ] as const)(
    "is told apart by its time when no check works on iOS (%i ms)",
    async (answerTime, state) => {
      vi.useFakeTimers();
      const engine = createEngine();
      engine.check.mockRejectedValue(new Error("not ready"));
      engine.request.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve("blocked"), answerTime)),
      );
      const hook = mount({ ...prompts, permission: "camera", engine, autoCheck: false });
      act(() => {
        void hook.current.request();
      });

      await run(() => vi.advanceTimersByTimeAsync(answerTime));

      expect(hook.current.state).toBe(state);
    },
  );

  it("opens no prompt on iOS after access that was known has expired", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const hook = mount({ ...prompts, permission: "location", engine });
    await settle();
    engine.check.mockResolvedValue("denied");
    engine.request.mockResolvedValue("blocked");

    await run(() => hook.current.request());

    expect(hook.current.state).toBe("blocked");
    expect(hook.seenStates()).not.toContain("blockedPrompt");
  });

  it("opens no prompt on iOS when provisional access came before it", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    engine.request.mockResolvedValue("blocked");
    const hook = mount({ ...prompts, permission: "notifications", engine });
    await settle();

    await run(() => hook.current.request());

    expect(hook.current.state).toBe("blocked");
    expect(hook.seenStates()).not.toContain("blockedPrompt");
  });

  it("leads to Settings on iOS when the permission was refused outside the flow", async () => {
    const engine = createEngine();
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    engine.check.mockResolvedValue("blocked");
    engine.request.mockResolvedValue("blocked");

    await run(() => hook.current.request());

    expect(hook.current.state).toBe("blockedPrompt");
  });

  it.each([true, false])(
    "can be simulated with the testing engine (autoCheck: %s)",
    async (autoCheck) => {
      const engine = createTestingEngine({ camera: "denied" });
      const hook = mount({ ...prompts, permission: "camera", engine, autoCheck });
      await settle();
      engine.setAnswer("camera", "blocked");

      await run(() => hook.current.request());
      expect(hook.current.state).toBe("blocked");

      await run(() => hook.current.request());
      expect(hook.current.state).toBe("blockedPrompt");
    },
  );

  it("is not followed by a second dialog when a callback calls request()", async () => {
    useAndroid();
    const engine = createEngine();
    engine.request.mockResolvedValue("denied");
    const answers: PermissionStatus[] = [];
    const hook = mount({
      ...prompts,
      permission: "camera",
      engine,
      onDeny: () => {
        void hook.current.request().then((status) => answers.push(status));
      },
    });
    await settle();

    await run(() => hook.current.request());

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(answers).toEqual(["denied"]);
  });

  describe("on Android", () => {
    const DIALOG_MS = 1_500;
    const SLOW_PHONE_MS = 900;

    beforeEach(() => {
      vi.useFakeTimers();
      useAndroid();
    });

    const answering = (...answers: Array<[PermissionStatus, number]>) => {
      const engine = createEngine();
      for (const [status, ms] of answers) {
        engine.request.mockImplementationOnce(
          () => new Promise((resolve) => setTimeout(() => resolve(status), ms)),
        );
      }
      return engine;
    };

    const askIn = (hook: ReturnType<typeof mount>) =>
      run(async () => {
        const answer = hook.current.request();
        await vi.advanceTimersByTimeAsync(DIALOG_MS);
        return answer;
      });

    it("rests in blocked when the user answered a dialog", async () => {
      const engine = answering(["blocked", DIALOG_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();

      expect(await askIn(hook)).toBe("blocked");

      expect(hook.current.state).toBe("blocked");
    });

    it("shows the blocked prompt when no dialog appeared", async () => {
      const engine = answering(["blocked", SLOW_PHONE_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();

      await askIn(hook);

      expect(hook.current.state).toBe("blockedPrompt");
    });

    it("shows the blocked prompt when no dialog appeared after a denied answer", async () => {
      const engine = answering(["denied", 100], ["blocked", 100]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      expect(hook.current.state).toBe("denied");

      await askIn(hook);

      expect(hook.current.state).toBe("blockedPrompt");
    });

    it("shows the blocked prompt on the attempt after a refusal, however long that takes", async () => {
      const engine = answering(["blocked", DIALOG_MS], ["blocked", DIALOG_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);

      await askIn(hook);

      expect(hook.current.state).toBe("blockedPrompt");
    });

    it("offers the dialog again after the user dismissed it", async () => {
      const engine = answering(["blocked", DIALOG_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      engine.check.mockResolvedValue("blocked");

      expect(await run(() => hook.current.check())).toBe("denied");

      expect(hook.current.state).toBe("prePrompt");
    });

    it("offers the dialog when it is unknown whether one can appear", async () => {
      const engine = createEngine();
      engine.check.mockResolvedValue("blocked");

      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();

      expect(hook.current.state).toBe("prePrompt");
    });

    it("goes straight to the blocked prompt, in every component, once no dialog appeared", async () => {
      const engine = answering(["blocked", 100]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      engine.check.mockResolvedValue("blocked");

      const other = mount({ ...prompts, permission: "camera", engine });
      await settle();

      expect(other.current.state).toBe("blockedPrompt");
    });

    it("goes straight to the blocked prompt after a second refusal", async () => {
      const engine = answering(["denied", DIALOG_MS], ["blocked", DIALOG_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      await askIn(hook);
      engine.check.mockResolvedValue("blocked");

      await run(() => hook.current.check());

      expect(hook.current.state).toBe("blockedPrompt");
    });

    it("offers the dialog when the engine says that it can appear again", async () => {
      const engine = answering(["blocked", 100]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      engine.check.mockResolvedValue("denied");

      await run(() => hook.current.check());

      expect(hook.current.state).toBe("prePrompt");
    });

    it("rests in blocked when the user closed a dialog after a visit to Settings", async () => {
      const engine = answering(["blocked", 100], ["blocked", DIALOG_MS]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      await run(() => hook.current.openSettings());
      await leaveAndReturn();

      await askIn(hook);

      expect(hook.current.state).toBe("blocked");
    });

    it("offers the dialog again after a visit to Settings", async () => {
      const engine = answering(["blocked", 100]);
      const hook = mount({ ...prompts, permission: "camera", engine });
      await settle();
      await askIn(hook);
      engine.check.mockResolvedValue("blocked");
      await run(() => hook.current.openSettings());
      await leaveAndReturn();
      expect(hook.current.state).toBe("blockedPrompt");
      await run(() => hook.current.dismissBlocked());

      await run(() => hook.current.check());

      expect(hook.current.state).toBe("prePrompt");
    });
  });
});

describe("check()", () => {
  it("resolves with the status", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("limited");
    const hook = mount({ ...prompts, permission: "photos", engine, autoCheck: false });

    expect(await run(() => hook.current.check())).toBe("limited");
  });

  it("does not leave granted, or repeat onGrant, when nothing changed", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant });
    await settle();
    hook.forgetStates();

    await run(() => hook.current.check());

    expect(new Set(hook.seenStates())).toEqual(new Set(["granted"]));
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("returns to idle and reports the error when the engine fails", async () => {
    const engine = createEngine();
    engine.check.mockRejectedValue(new Error("native module missing"));
    const hook = mount({ ...prompts, permission: "camera", engine, autoCheck: false });

    expect(await run(() => hook.current.check())).toBe("denied");

    expect(hook.current.state).toBe("idle");
    expect(reportedFailures()).toEqual([expect.stringMatching(/"camera".*check/)]);
  });

  it("counts as failed when the engine does not answer within five seconds", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.check.mockReturnValue(new Promise(() => {}));
    const hook = mount({ ...prompts, permission: "camera", engine });
    expect(hook.current.state).toBe("checking");

    await run(() => vi.advanceTimersByTimeAsync(5_000));

    expect(hook.current.state).toBe("idle");
    expect(reportedFailures()).toEqual([expect.stringMatching(/"camera".*check/)]);
  });

  it.each(["earlier", "later"] as const)(
    "works when the %s of two calls fails",
    async (failing) => {
      const status = deferred<PermissionStatus>();
      const works = () => status.promise;
      const fails = () => Promise.reject(new Error("not ready"));
      const engine = createEngine();
      for (const check of failing === "earlier" ? [fails, works] : [works, fails]) {
        engine.check.mockImplementationOnce(check);
      }
      const hook = mount({ ...prompts, permission: "camera", engine, autoCheck: false });
      await run(() => {
        void hook.current.check();
        void hook.current.check();
      });

      await run(() => status.resolve("denied"));

      expect(hook.current.state).toBe("prePrompt");
    },
  );

  it("does not take back access that was given while it was running", async () => {
    const early = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(early.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    const other = mount({ ...prompts, permission: "camera", engine, autoCheck: false });
    await run(() => hook.current.request());
    expect(hook.current.state).toBe("granted");

    await run(() => early.resolve("denied"));

    expect(hook.current.state).toBe("granted");
    expect(other.current.state).toBe("granted");
  });

  it("changes nothing for other components after its component is gone", async () => {
    const early = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(early.promise);
    const gone = mount({ ...prompts, permission: "camera", engine });
    gone.unmount();
    const other = mount({ ...prompts, permission: "camera", engine });
    await run(() => other.current.request());

    await run(() => early.resolve("denied"));

    expect(other.current.state).toBe("granted");
  });

  it("resolves with the dialog's answer when skipPrePrompt asks right away", async () => {
    const engine = createEngine();
    const hook = mount({ permission: "camera", engine, autoCheck: false, skipPrePrompt: true });

    expect(await run(() => hook.current.check())).toBe("granted");
    expect(hook.seenStates()).not.toContain("prePrompt");
  });

  it("opens no second dialog when the user refused while it was running", async () => {
    useAndroid();
    const answer = deferred<PermissionStatus>();
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ permission: "camera", engine, skipPrePrompt: true });
    await settle();
    engine.check.mockReturnValueOnce(slow.promise);
    act(() => {
      void hook.current.check();
    });
    await run(() => answer.resolve("denied"));

    await run(() => slow.resolve("denied"));

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(hook.current.state).toBe("denied");
  });
});

describe("a check that ends late", () => {
  it("does not take back access that a request gave in the meantime", async () => {
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const map = mount({ ...prompts, permission: "location", engine });
    const button = mount({ ...prompts, permission: "location", engine });
    await settle();
    engine.check.mockReturnValueOnce(slow.promise).mockResolvedValue("denied");
    act(() => {
      void map.current.check();
    });
    await run(() => button.current.request());

    await run(() => slow.resolve("denied"));

    expect([map.current.state, button.current.state]).toEqual(["granted", "granted"]);
  });

  it("does not open a prompt again that the user has closed", async () => {
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const hook = mount({ ...prompts, permission: "location", engine });
    await settle();
    engine.check.mockResolvedValueOnce("denied").mockReturnValueOnce(slow.promise);
    await run(() => {
      void hook.current.check();
      void hook.current.check();
    });
    expect(hook.current.state).toBe("prePrompt");
    act(() => hook.current.dismiss());

    await run(() => slow.resolve("denied"));

    expect(hook.current.state).toBe("denied");
  });
});

describe("openSettings()", () => {
  it("is not disturbed by an earlier check that ends before the user is back", async () => {
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    engine.check.mockReturnValueOnce(slow.promise).mockResolvedValue("blocked");
    await run(() => {
      void hook.current.check();
      void hook.current.check();
    });
    expect(hook.current.state).toBe("blockedPrompt");
    await run(() => hook.current.openSettings());

    await run(() => slow.resolve("blocked"));

    expect(hook.current.state).toBe("openingSettings");
    engine.check.mockResolvedValue("granted");
    await leaveAndReturn();
    expect(hook.current.state).toBe("granted");
  });

  it("applies the new status after the blocked prompt was dismissed", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValueOnce("blocked").mockResolvedValue("granted");
    const onSettingsReturn = vi.fn();
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onSettingsReturn, onGrant });
    await settle();
    act(() => hook.current.dismissBlocked());

    await run(() => hook.current.openSettings());
    expect(hook.current.state).toBe("denied");
    await leaveAndReturn();

    expect(hook.current.state).toBe("granted");
    expect(hook.current.nativeStatus).toBe("granted");
    expect(onSettingsReturn.mock.calls).toEqual([[true]]);
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("applies an upgrade from limited to full access", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValueOnce("limited").mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "photos", engine, onGrant });
    await settle();
    hook.forgetStates();

    await run(() => hook.current.openSettings());
    await leaveAndReturn();

    expect(hook.current.state).toBe("granted");
    expect(hook.seenStates().every((state) => state === "limited" || state === "granted")).toBe(
      true,
    );
    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("reopens the blocked prompt when nothing changed in Settings", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("blocked");
    const onSettingsReturn = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onSettingsReturn });
    await settle();

    await run(() => hook.current.openSettings());
    expect(hook.current.state).toBe("openingSettings");
    await leaveAndReturn();

    expect(hook.current.state).toBe("blockedPrompt");
    expect(onSettingsReturn.mock.calls).toEqual([[false]]);
  });

  it("returns to the blocked prompt when Settings cannot be opened", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("blocked");
    engine.openSettings.mockRejectedValue(new Error("cannot open"));
    const onSettingsReturn = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onSettingsReturn });
    await settle();

    await run(() => hook.current.openSettings());
    expect(hook.current.state).toBe("blockedPrompt");

    await leaveAndReturn();
    expect(onSettingsReturn).not.toHaveBeenCalled();
  });
});

describe("recheckOnForeground", () => {
  it("never leaves granted, or repeats onGrant, while access stays", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({
      ...prompts,
      permission: "camera",
      engine,
      recheckOnForeground: true,
      onGrant,
    });
    await settle();
    hook.forgetStates();

    await leaveAndReturn();
    await leaveAndReturn();

    expect(engine.check).toHaveBeenCalledTimes(3);
    expect(new Set(hook.seenStates())).toEqual(new Set(["granted"]));
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["denied", "prePrompt"],
    ["blocked", "blockedPrompt"],
  ] as const)("restarts the flow when access was removed (%s)", async (status, state) => {
    const engine = createEngine();
    engine.check.mockResolvedValueOnce("granted").mockResolvedValue(status);
    const hook = mount({ ...prompts, permission: "camera", engine, recheckOnForeground: true });
    await settle();

    await leaveAndReturn();

    expect(hook.current.state).toBe(state);
    expect(hook.current.isGranted).toBe(false);
  });

  it("restarts the flow in every component that checks for itself", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const config = { ...prompts, permission: "camera", engine, recheckOnForeground: true };
    const hooks = [mount(config), mount(config)];
    await settle();
    engine.check.mockResolvedValue("denied");

    await leaveAndReturn();

    expect(hooks.map((hook) => hook.current.state)).toEqual(["prePrompt", "prePrompt"]);
  });

  it("does not reopen a prompt the user closed", async () => {
    const engine = createEngine();
    const hook = mount({ ...prompts, permission: "camera", engine, recheckOnForeground: true });
    await settle();
    act(() => hook.current.dismiss());

    await leaveAndReturn();

    expect(hook.current.state).toBe("denied");
  });

  it("stays quiet when the return comes from the system dialog", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ ...prompts, permission: "camera", engine, recheckOnForeground: true });
    await settle();
    act(() => {
      void hook.current.request();
    });
    await settle();
    engine.check.mockClear();

    await leaveAndReturn();

    expect(engine.check).not.toHaveBeenCalled();
    expect(hook.current.state).toBe("requesting");
    await run(() => answer.resolve("granted"));
    expect(hook.current.state).toBe("granted");
  });

  it("opens the dialog, not the pre-prompt, while the first check is running", async () => {
    useAndroid();
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(slow.promise);
    const hook = mount({
      permission: "camera",
      engine,
      recheckOnForeground: true,
      skipPrePrompt: true,
    });

    await leaveAndReturn();
    await run(() => slow.resolve("denied"));

    expect(hook.seenStates()).not.toContain("prePrompt");
    expect(hook.current.state).toBe("granted");
    expect(engine.request).toHaveBeenCalledTimes(1);
  });

  it("does not open a dialog by itself when skipPrePrompt is set", async () => {
    useAndroid();
    const engine = createEngine();
    engine.request.mockResolvedValue("denied");
    mount({ permission: "camera", engine, recheckOnForeground: true, skipPrePrompt: true });
    await settle();
    expect(engine.request).toHaveBeenCalledTimes(1);

    await leaveAndReturn();

    expect(engine.request).toHaveBeenCalledTimes(1);
  });
});

describe("callbacks", () => {
  it("that throw do not break the flow, or other components", async () => {
    const rejections = catchRejections();
    const engine = createEngine();
    const failure = new Error("Bug in the app");
    const onGrant = vi.fn();
    const asking = mount({ ...prompts, permission: "camera", engine, onGrant });
    mount({
      ...prompts,
      permission: "camera",
      engine,
      onGrant: () => {
        throw failure;
      },
    });
    await settle();

    expect(await run(() => asking.current.request())).toBe("granted");

    expect(onGrant).toHaveBeenCalledTimes(1);
    await nextTask();
    rejections.restore();
    expect(rejections.errors).toEqual([failure]);
  });

  it("do not break the flow either when the debug function throws", async () => {
    const rejections = catchRejections();
    const failure = new Error("Bug in the app");
    const engine = createEngine();
    const debug = () => {
      throw failure;
    };
    const hook = mount({ ...prompts, permission: "camera", engine, debug });
    await settle();

    expect(hook.current.state).toBe("prePrompt");
    await nextTask();
    rejections.restore();
    expect(new Set(rejections.errors)).toEqual(new Set([failure]));
  });

  it("fire once per event in StrictMode", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant }, inStrictMode);
    await settle();

    await run(() => hook.current.request());

    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("may update a parent component", async () => {
    const engine = createEngine();
    const results: PermissionHandlerResult[] = [];
    function Child(props: { onGrant: () => void }) {
      results.push(
        usePermissionHandler({ ...prompts, permission: "camera", engine, onGrant: props.onGrant }),
      );
      return null;
    }
    function Parent() {
      const [ready, setReady] = useState(false);
      return createElement(
        "Screen",
        { ready },
        createElement(Child, { onGrant: () => setReady(true) }),
      );
    }
    const root = render(createElement(Parent));
    await settle();

    await run(() => results[results.length - 1]?.request());

    expect(root.root.findByType("Screen" as never).props.ready).toBe(true);
    expect(errors.containing("Cannot update a component")).toEqual([]);
  });

  it("use the functions of the latest render", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const first = vi.fn();
    const second = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant: first });
    await settle();
    act(() => {
      void hook.current.request();
    });

    hook.update({ ...prompts, permission: "camera", engine, onGrant: second });
    await run(() => answer.resolve("granted"));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("stay silent after unmount and after reset()", async () => {
    const onGrant = vi.fn();
    const answers = [deferred<PermissionStatus>(), deferred<PermissionStatus>()];
    const engines = answers.map((answer) => {
      const engine = createEngine();
      engine.request.mockReturnValue(answer.promise);
      return engine;
    });
    const unmounted = mount({ ...prompts, permission: "camera", engine: engines[0], onGrant });
    const reset = mount({ ...prompts, permission: "camera", engine: engines[1], onGrant });
    await settle();
    act(() => {
      void unmounted.current.request();
      void reset.current.request();
    });
    unmounted.unmount();
    act(() => reset.current.reset());

    await run(() => {
      for (const answer of answers) answer.resolve("granted");
    });

    expect(onGrant).not.toHaveBeenCalled();
    expect(reset.current.state).toBe("idle");
  });

  it("do not report a denial when there was no prompt to dismiss", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onDeny = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onDeny });
    await settle();

    act(() => {
      hook.current.dismiss();
      hook.current.dismissBlocked();
    });

    expect(hook.current.state).toBe("granted");
    expect(onDeny).not.toHaveBeenCalled();
  });
});

describe("requestFullAccess()", () => {
  it("applies the upgrade without leaving the access states", async () => {
    const engine = createEngine({
      requestFullAccess: vi.fn().mockResolvedValue("granted"),
    });
    engine.check.mockResolvedValueOnce("limited").mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "photos", engine, onGrant });
    await settle();
    hook.forgetStates();

    expect(await run(() => hook.current.requestFullAccess())).toBe("granted");

    expect(hook.current.state).toBe("granted");
    expect(hook.seenStates().every((state) => state === "limited" || state === "granted")).toBe(
      true,
    );
    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("does not repeat onGrant when the selection stays limited", async () => {
    const engine = createEngine({
      requestFullAccess: vi.fn().mockResolvedValue("limited"),
    });
    engine.check.mockResolvedValue("limited");
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "photos", engine, onGrant });
    await settle();

    await run(() => hook.current.requestFullAccess());

    expect(hook.current.state).toBe("limited");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("tells the other components when the one that opened the picker is gone", async () => {
    const picker = deferred<PermissionStatus>();
    const engine = createEngine({ requestFullAccess: () => picker.promise });
    engine.check.mockResolvedValue("limited");
    const onGrant = vi.fn();
    const opener = mount({ ...prompts, permission: "photos", engine, onGrant });
    const other = mount({ ...prompts, permission: "photos", engine });
    await settle();
    act(() => {
      void opener.current.requestFullAccess();
    });
    opener.unmount();

    await run(() => picker.resolve("granted"));

    expect(other.current.state).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });
});

describe("components that use the same engine", () => {
  it("agree on the status of a permission", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const first = mount({ ...prompts, permission: "camera", engine });
    const second = mount({ ...prompts, permission: "camera", engine, onGrant });
    const other = mount({ ...prompts, permission: "microphone", engine });
    await settle();

    await run(() => first.current.request());

    expect(first.current.state).toBe("granted");
    expect(second.current.state).toBe("granted");
    expect(second.current.nativeStatus).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(other.current.state).toBe("prePrompt");
  });

  it("hear about full access that came back after a limited selection", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const first = mount({ ...prompts, permission: "photos", engine });
    const second = mount({ ...prompts, permission: "photos", engine, onGrant });
    await settle();
    await run(() => second.current.request());
    engine.check.mockResolvedValue("limited");
    await run(() => first.current.check());
    expect(second.current.state).toBe("limited");
    expect(onGrant).toHaveBeenCalledTimes(1);

    engine.check.mockResolvedValue("granted");
    await run(() => first.current.check());

    expect(second.current.state).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("do not pile a blocked prompt on a refusal made elsewhere", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const first = mount({ ...prompts, permission: "camera", engine });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();

    await run(() => first.current.request());

    expect(second.current.state).toBe("blocked");
    expect(second.seenStates()).not.toContain("blockedPrompt");
  });

  it("open no prompt of their own when one of them finds that access is gone", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const first = mount({ ...prompts, permission: "camera", engine });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();
    second.forgetStates();
    engine.check.mockResolvedValue("denied");

    await run(() => first.current.check());

    expect(first.current.state).toBe("prePrompt");
    expect(new Set(second.seenStates())).toEqual(new Set(["granted", "denied"]));
  });

  describe.each([
    ["iOS", "blocked"],
    ["Android", "denied"],
  ] as const)("open no prompt after a refusal elsewhere (%s)", (platform, refusal) => {
    async function mountWithExpiredAccess(recheckOnForeground = false) {
      if (platform === "Android") useAndroid();
      const engine = createEngine();
      engine.check.mockResolvedValue("granted");
      const map = mount({ ...prompts, permission: "location", engine, recheckOnForeground });
      const button = mount({ ...prompts, permission: "location", engine });
      await settle();
      map.forgetStates();
      engine.check.mockResolvedValue("denied");
      return { engine, map, button };
    }

    it("when their access had expired", async () => {
      const { engine, map, button } = await mountWithExpiredAccess();
      engine.request.mockResolvedValue(refusal);

      await run(() => button.current.request());

      expect(button.current.state).toBe(refusal);
      expect(new Set(map.seenStates())).toEqual(new Set(["granted", refusal]));
    });

    it("when they check again as the dialog closes", async () => {
      const { engine, map, button } = await mountWithExpiredAccess(true);
      const answer = deferred<PermissionStatus>();
      engine.request.mockReturnValue(answer.promise);
      void ask(button);
      await settle();
      await setAppState(platform === "iOS" ? "inactive" : "background");
      engine.check.mockResolvedValue(refusal);

      await setAppState("active");
      await run(() => answer.resolve(refusal));

      expect(new Set(map.seenStates())).toEqual(new Set(["granted", refusal]));
    });

    it.each(["before", "after"] as const)(
      "when a check that was running ends %s the answer",
      async (order) => {
        const { engine, map, button } = await mountWithExpiredAccess();
        const answer = deferred<PermissionStatus>();
        const slow = deferred<PermissionStatus>();
        engine.request.mockReturnValue(answer.promise);
        void ask(button);
        await settle();
        engine.check.mockReturnValueOnce(slow.promise);
        act(() => {
          void map.current.check();
        });

        for (const end of order === "before" ? [slow, answer] : [answer, slow]) {
          await run(() => end.resolve(refusal));
        }

        expect(new Set(map.seenStates())).toEqual(new Set(["granted", refusal]));
      },
    );

    it("when they were just being mounted", async () => {
      const { engine, button } = await mountWithExpiredAccess();
      const slow = deferred<PermissionStatus>();
      engine.request.mockResolvedValue(refusal);
      const mounting = mount({ ...prompts, permission: "location", engine, autoCheck: false });
      engine.check.mockReturnValueOnce(slow.promise);
      act(() => {
        void mounting.current.check();
      });

      await run(() => button.current.request());
      await run(() => slow.resolve(refusal));

      expect(new Set(mounting.seenStates())).toEqual(new Set(["idle", "checking", refusal]));
    });

    it("and a gate shows its fallback", async () => {
      const { engine, button } = await mountWithExpiredAccess();
      engine.check.mockResolvedValueOnce("granted");
      const gate = render(
        createElement(
          PermissionGate,
          { ...prompts, permission: "location", engine, fallback: "list" },
          "map",
        ),
      );
      await settle();
      expect(gate.toJSON()).toBe("map");
      engine.request.mockResolvedValue(refusal);

      await run(() => button.current.request());

      expect(gate.toJSON()).toBe("list");
    });
  });

  it("show that access is gone while another one waits for an answer", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    engine.request.mockReturnValue(answer.promise);
    const map = mount({ ...prompts, permission: "location", engine });
    const button = mount({ ...prompts, permission: "location", engine });
    await settle();
    map.forgetStates();
    engine.check.mockResolvedValue("denied");
    void ask(button);
    await settle();

    expect(await run(() => map.current.check())).toBe("denied");
    expect(map.current.state).toBe("denied");

    await run(() => answer.resolve("granted"));
    expect(new Set(map.seenStates())).toEqual(new Set(["granted", "denied"]));
    expect(map.current.state).toBe("granted");
  });

  it("share one dialog when they ask for the same permission", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const first = mount({ ...prompts, permission: "camera", engine });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();

    const answers = await run(() => {
      const calls = [first.current.request(), second.current.request()];
      answer.resolve("blocked");
      return Promise.all(calls);
    });

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(answers).toEqual(["blocked", "blocked"]);
    expect([first.current.state, second.current.state]).toEqual(["blocked", "blocked"]);
  });

  it("open no prompt when one of them joins the dialog as the user refuses", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const first = mount({ ...prompts, permission: "camera", engine });
    const second = mount({ ...prompts, permission: "camera", engine });
    await settle();
    void ask(first);
    await settle();
    engine.check.mockResolvedValue("blocked");
    void ask(second);
    await settle();

    await run(() => answer.resolve("blocked"));

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect([first.current.state, second.current.state]).toEqual(["blocked", "blocked"]);
    expect(second.seenStates()).not.toContain("blockedPrompt");
  });

  it("open one dialog at a time", async () => {
    const answers = {
      camera: deferred<PermissionStatus>(),
      microphone: deferred<PermissionStatus>(),
    };
    const engine = createEngine();
    engine.request.mockImplementation((permission) =>
      permission === "camera" ? answers.camera.promise : answers.microphone.promise,
    );
    const camera = mount({ permission: "camera", engine, skipPrePrompt: true });
    const microphone = mount({ permission: "microphone", engine, skipPrePrompt: true });
    await settle();

    expect(engine.request.mock.calls).toEqual([["camera"]]);
    expect(microphone.current.state).toBe("requesting");

    await run(() => answers.camera.resolve("granted"));
    expect(engine.request.mock.calls).toEqual([["camera"], ["microphone"]]);

    await run(() => answers.microphone.resolve("granted"));
    expect([camera.current.state, microphone.current.state]).toEqual(["granted", "granted"]);
  });

  it.each(["reset", "unmount"] as const)(
    "drop a dialog that still waits for its turn after %s",
    async (end) => {
      const camera = deferred<PermissionStatus>();
      const engine = createEngine();
      engine.request.mockReturnValueOnce(camera.promise);
      const first = mount({ permission: "camera", engine, autoCheck: false });
      const second = mount({ permission: "microphone", engine, autoCheck: false });
      let isSettled = false;
      await run(() => {
        void first.current.request();
        void second.current.request().then(() => {
          isSettled = true;
        });
      });

      if (end === "reset") act(() => second.current.reset());
      else second.unmount();
      await run(() => camera.resolve("granted"));

      expect(engine.request.mock.calls).toEqual([["camera"]]);
      expect(isSettled).toBe(true);
    },
  );

  it("keep a dialog in line while one of them still waits for it", async () => {
    const camera = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValueOnce(camera.promise);
    const first = mount({ permission: "camera", engine, autoCheck: false });
    const second = mount({ permission: "microphone", engine, autoCheck: false });
    const third = mount({ permission: "microphone", engine, autoCheck: false });
    await run(() => {
      void first.current.request();
      void second.current.request();
      void third.current.request();
    });

    second.unmount();
    await run(() => camera.resolve("granted"));

    expect(engine.request.mock.calls).toEqual([["camera"], ["microphone"]]);
    expect(third.current.state).toBe("granted");
  });

  it("are not held up by a request that never answers", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.request.mockImplementation((permission) =>
      permission === "camera" ? new Promise(() => {}) : Promise.resolve("granted"),
    );
    mount({ permission: "camera", engine, skipPrePrompt: true });
    const microphone = mount({ permission: "microphone", engine, skipPrePrompt: true });
    await settle();

    await setAppState("inactive");
    await run(() => vi.advanceTimersByTimeAsync(60_000));
    expect(engine.request).toHaveBeenCalledTimes(1);

    await setAppState("active");
    await run(() => vi.advanceTimersByTimeAsync(5_000));
    expect(microphone.current.state).toBe("granted");
  });
});

describe("requestTimeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useAndroid(36);
  });

  it("does not run while the system dialog is open", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onTimeout = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onTimeout });
    await settle();
    act(() => {
      void hook.current.request();
    });

    await setAppState("background");
    await run(() => vi.advanceTimersByTimeAsync(60_000));
    await setAppState("active");
    await run(() => answer.resolve("granted"));

    expect(onTimeout).not.toHaveBeenCalled();
    expect(hook.current.state).toBe("granted");
  });

  it("shows the blocked prompt when no dialog appears and nothing answers", async () => {
    const engine = createEngine();
    engine.request.mockReturnValue(new Promise(() => {}));
    const onTimeout = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onTimeout });
    await settle();

    const status = await run(async () => {
      const answer = hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
      return answer;
    });

    expect(status).toBe("blocked");
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(hook.current.state).toBe("blockedPrompt");
  });

  it.each([1_000, 5_000, 20_000])(
    "after %i ms is not followed by a second request when onTimeout calls request()",
    async (requestTimeout) => {
      const engine = createEngine();
      engine.request.mockReturnValue(new Promise(() => {}));
      const again = vi.fn();
      const hook: { current?: PermissionHandlerResult } = {};
      const mounted = mount({
        ...prompts,
        permission: "camera",
        engine,
        requestTimeout,
        onTimeout: () => {
          void hook.current?.request().then(again);
        },
      });
      hook.current = mounted.current;
      await settle();

      await run(async () => {
        void mounted.current.request();
        await vi.advanceTimersByTimeAsync(requestTimeout);
      });

      expect(engine.request).toHaveBeenCalledTimes(1);
      expect(again).toHaveBeenCalledWith("blocked");
      expect(mounted.current.state).toBe("blockedPrompt");
    },
  );

  it("leaves no trace of access that is gone", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    engine.request.mockReturnValue(new Promise(() => {}));
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant });
    await settle();
    engine.check.mockResolvedValue("denied");
    void ask(hook);
    await run(() => vi.advanceTimersByTimeAsync(5_000));

    expect(hook.current.state).toBe("blockedPrompt");
    expect(hook.current.nativeStatus).toBe("denied");

    engine.check.mockResolvedValue("granted");
    await run(() => hook.current.openSettings());
    await leaveAndReturn();
    expect(onGrant).toHaveBeenCalledTimes(2);
  });

  it("still ends the request after a component without a timeout has asked again", async () => {
    useAndroid(34);
    const engine = createEngine();
    engine.request.mockReturnValue(new Promise(() => {}));
    const onTimeout = vi.fn();
    const config = { ...prompts, permission: "camera", engine };
    const first = mount({ ...config, requestTimeout: 8_000, onTimeout });
    const second = mount(config);
    await settle();
    void ask(first);
    await run(() => vi.advanceTimersByTimeAsync(6_000));
    void ask(second);

    await run(() => vi.advanceTimersByTimeAsync(8_000));

    expect(first.current.state).toBe("blockedPrompt");
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("finds access that exists although nothing answered", async () => {
    const engine = createEngine();
    engine.request.mockReturnValue(new Promise(() => {}));
    const onTimeout = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onTimeout });
    await settle();
    engine.check.mockResolvedValue("granted");

    await run(async () => {
      void hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
    });

    expect(hook.current.state).toBe("granted");
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("is remembered as a request without a dialog", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("blocked");
    engine.request.mockReturnValue(new Promise(() => {}));
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    expect(hook.current.state).toBe("prePrompt");
    await run(async () => {
      void hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
    });
    act(() => hook.current.dismissBlocked());

    await run(() => hook.current.check());

    expect(hook.current.state).toBe("blockedPrompt");
  });

  it.each([true, false])("accepts a grant that arrives late (autoCheck: %s)", async (autoCheck) => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, autoCheck, onGrant });
    await settle();
    await run(async () => {
      void hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(hook.current.state).toBe("blockedPrompt");

    await run(() => answer.resolve("granted"));

    expect(hook.current.state).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("offers the dialog again after a grant that arrived late", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    await run(async () => {
      void hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await run(() => answer.resolve("granted"));

    engine.check.mockResolvedValue("blocked");
    await run(() => hook.current.check());

    expect(hook.current.state).toBe("prePrompt");
  });

  it("ignores an outdated refusal that arrives after access was given in Settings", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    await run(async () => {
      void hook.current.request();
      await vi.advanceTimersByTimeAsync(5_000);
    });
    engine.check.mockResolvedValue("granted");
    await run(() => hook.current.openSettings());
    await leaveAndReturn();
    expect(hook.current.state).toBe("granted");

    await run(() => answer.resolve("blocked"));

    expect(hook.current.state).toBe("granted");
  });
});

describe("a changed permission prop", () => {
  it("starts a new flow for the new permission", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => {
      void hook.current.request();
    });
    engine.check.mockResolvedValue("limited");

    hook.update({ ...prompts, permission: "photos", engine });
    await settle();
    expect(engine.check).toHaveBeenLastCalledWith("photos");
    expect(hook.current.state).toBe("limited");

    await run(() => answer.resolve("blocked"));
    expect(hook.current.state).toBe("limited");
    expect(hook.current.nativeStatus).toBe("limited");
  });
});

describe("a changed engine prop", () => {
  it("keeps the answer of the old engine away from components of the new one", async () => {
    const answer = deferred<PermissionStatus>();
    const before = createEngine();
    before.request.mockReturnValue(answer.promise);
    const after = createEngine();
    const other = mount({ ...prompts, permission: "camera", engine: after });
    const hook = mount({ ...prompts, permission: "camera", engine: before });
    await settle();
    act(() => {
      void hook.current.request();
    });

    hook.update({ ...prompts, permission: "camera", engine: after });
    await run(() => answer.resolve("granted"));

    expect(hook.current.state).toBe("granted");
    expect(other.current.state).toBe("prePrompt");
  });
});

describe("a component that is hidden and shown again", () => {
  const hidden = async (flow: ReturnType<typeof createPermissionFlow>, action: () => void) => {
    flow.disconnect();
    action();
    await settle();
  };

  it("follows the real status after a dialog was open", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const flow = createPermissionFlow("camera", () => ({ engine }));
    await flow.check();
    void flow.request();
    await hidden(flow, () => answer.resolve("granted"));
    engine.check.mockResolvedValue("granted");

    await flow.check();

    expect(flow.getSnapshot().state).toBe("granted");
  });

  it("resolves request() with the status that it has just read", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const flow = createPermissionFlow("camera", () => ({ engine }));
    const answer = flow.request();

    flow.disconnect();

    expect(await answer).toBe("granted");
    expect(engine.request).not.toHaveBeenCalled();
  });

  it("gets the answer of a dialog that stayed open", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const flow = createPermissionFlow("camera", () => ({ engine, onGrant }));
    subscribeToStatus(engine, "camera", flow.sync);
    await flow.check();
    void flow.request();
    await settle();
    flow.disconnect();
    await flow.check();
    expect(flow.getSnapshot().state).toBe("prePrompt");

    await run(() => answer.resolve("granted"));

    expect(flow.getSnapshot().state).toBe("granted");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("offers Settings again after Settings was open", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("blocked");
    const flow = createPermissionFlow("camera", () => ({ engine }));
    await flow.check();
    await flow.openSettings();
    expect(flow.getSnapshot().state).toBe("openingSettings");
    await hidden(flow, () => {});

    await flow.check();

    expect(flow.getSnapshot().state).toBe("blockedPrompt");
  });

  it.skipIf(!hasActivity)("shows what the permission protects, inside <Activity>", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const { root, hide, show } = mountInActivity(
      createElement(PermissionGate, { ...prompts, engine, permission: "camera" }, "CHILDREN"),
    );
    await settle();
    act(() => {
      void root.root.findAllByProps({ accessibilityRole: "button" })[0]?.props.onPress();
    });
    await hide();
    await run(() => answer.resolve("granted"));
    engine.check.mockResolvedValue("granted");

    await show();
    await settle();

    expect(root.toJSON()).toBe("CHILDREN");
  });
});

describe("after reset()", () => {
  it("an answer that comes after a timeout changes nothing", async () => {
    vi.useFakeTimers();
    const late = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(late.promise);
    const config = { ...prompts, permission: "camera", engine, requestTimeout: 1_000 };
    const hook = mount(config);
    const other = mount(config);
    await settle();
    void ask(hook);
    await run(() => vi.advanceTimersByTimeAsync(1_000));
    expect(hook.current.state).toBe("blockedPrompt");

    act(() => hook.current.reset());
    await run(() => late.resolve("granted"));

    expect(hook.current.state).toBe("idle");
    expect(other.current.state).toBe("granted");
  });

  it("the component hears of the answers to later requests", async () => {
    const engine = createEngine();
    const hook = mount({ ...prompts, permission: "camera", engine });
    const other = mount({ ...prompts, permission: "camera", engine });
    await settle();
    act(() => hook.current.reset());

    await run(() => other.current.request());

    expect(hook.current.state).toBe("granted");
  });
});

describe("the returned actions", () => {
  it("keep their identity between renders", async () => {
    const engine = createEngine();
    const hook = mount({ ...prompts, permission: "camera", engine });
    const { request, check, dismiss, dismissBlocked, openSettings, reset, refresh } = hook.current;
    await settle();
    hook.update({ ...prompts, permission: "camera", engine, onGrant: () => {} });

    expect(hook.current).toMatchObject({
      request,
      check,
      dismiss,
      dismissBlocked,
      openSettings,
      reset,
      refresh,
    });
  });
});
