import { type ReactNode, StrictMode, createElement, useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEngine,
  deferred,
  leaveAndReturn,
  mountHook,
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

describe("onGrant", () => {
  it("answers every request(), also when access already exists", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    const onGrant = vi.fn();
    const hook = mount({ permission: "camera", engine, autoCheck: false, onGrant });

    await run(() => hook.current.request());
    await run(() => hook.current.request());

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

  it("resolves with the dialog's answer when skipPrePrompt asks right away", async () => {
    const engine = createEngine();
    const hook = mount({ permission: "camera", engine, autoCheck: false, skipPrePrompt: true });

    expect(await run(() => hook.current.check())).toBe("granted");
    expect(hook.seenStates()).not.toContain("prePrompt");
  });
});

describe("openSettings()", () => {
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

    await leaveAndReturn();

    expect(engine.check).toHaveBeenCalledTimes(1);
    expect(hook.current.state).toBe("requesting");
    await run(() => answer.resolve("granted"));
    expect(hook.current.state).toBe("granted");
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

  it("accepts a grant that arrives late", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const hook = mount({ ...prompts, permission: "camera", engine, onGrant });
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
