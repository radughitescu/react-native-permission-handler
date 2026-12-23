import { StrictMode, createElement } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEngine,
  deferred,
  leaveAndReturn,
  mountHook,
  resetHarness,
  run,
  settle,
  spyOnErrors,
  useAndroid,
} from "../../test/harness";
import type { MultiPermissionEntry, MultiplePermissionsConfig, PermissionStatus } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../engines/auto", async () => (await import("../../test/harness")).autoEngine);

import { useMultiplePermissions } from "./use-multiple-permissions";
import { usePermissionHandler } from "./use-permission-handler";

const prompts = {
  prePrompt: { title: "Access", message: "Needed for calls." },
  blockedPrompt: { title: "Access is off", message: "You can turn it on in Settings." },
};

const entry = (
  id: string,
  callbacks: Partial<MultiPermissionEntry> = {},
): MultiPermissionEntry => ({
  id,
  permission: `native.${id}`,
  ...prompts,
  ...callbacks,
});

const camera = entry("camera");
const microphone = entry("microphone");

function mount(config: Partial<MultiplePermissionsConfig>) {
  return mountHook(useMultiplePermissions, {
    permissions: [camera, microphone],
    strategy: "sequential",
    autoCheck: false,
    ...config,
  });
}

function reporting(statuses: Record<string, PermissionStatus>) {
  const engine = createEngine();
  engine.check.mockImplementation(async (permission) => statuses[permission] ?? "denied");
  return engine;
}

let errors: ReturnType<typeof spyOnErrors>;

beforeEach(() => {
  errors = spyOnErrors();
});

afterEach(() => {
  resetHarness();
  errors.restore();
});

describe("onAllGranted", () => {
  it.each(["sequential", "parallel"] as const)(
    "stays silent when a permission is unavailable (%s)",
    async (strategy) => {
      const engine = reporting({ "native.camera": "granted", "native.microphone": "unavailable" });
      const onAllGranted = vi.fn();
      const hook = mount({ engine, strategy, onAllGranted });

      await run(() => hook.current.request());

      expect(hook.current.statuses).toEqual({ camera: "granted", microphone: "unavailable" });
      expect(hook.current.allGranted).toBe(false);
      expect(hook.current.activePermission).toBeNull();
      expect(onAllGranted).not.toHaveBeenCalled();
    },
  );

  it("counts limited access, and fires after the callbacks of the entries", async () => {
    const calls: string[] = [];
    const engine = createEngine();
    engine.request.mockResolvedValueOnce("limited").mockResolvedValueOnce("granted");
    const hook = mount({
      engine,
      permissions: [
        entry("photos", { onGrant: () => calls.push("photos") }),
        entry("camera", { onGrant: () => calls.push("camera") }),
      ],
      onAllGranted: () => calls.push("all"),
    });

    await run(() => hook.current.request());
    await run(() => hook.current.handlers.photos?.request());
    expect(hook.current.statuses.photos).toBe("limited");
    expect(hook.current.activePermission).toBe("camera");
    await run(() => hook.current.handlers.camera?.request());

    expect(calls).toEqual(["photos", "camera", "all"]);
  });

  it("fires on every request() that finds everything granted", async () => {
    const engine = reporting({ "native.camera": "granted", "native.microphone": "granted" });
    const onAllGranted = vi.fn();
    const hook = mount({ engine, autoCheck: true, onAllGranted });
    await settle();
    expect(onAllGranted).not.toHaveBeenCalled();

    await run(() => hook.current.request());
    await run(() => hook.current.request());

    expect(onAllGranted).toHaveBeenCalledTimes(2);
  });
});

describe("an engine failure", () => {
  it("does not lock the flow", async () => {
    const engine = createEngine();
    engine.check.mockRejectedValueOnce(new Error("native module missing"));
    const hook = mount({ engine });

    await run(() => hook.current.request());
    expect(hook.current.statuses).toEqual({ camera: "idle", microphone: "prePrompt" });
    expect(hook.current.activePermission).toBe("microphone");
    act(() => hook.current.handlers.microphone?.dismiss());

    await run(() => hook.current.request());
    expect(hook.current.activePermission).toBe("camera");
  });

  it("during the check on mount leaves the other permissions usable", async () => {
    const engine = createEngine();
    engine.check.mockRejectedValueOnce(new Error("native module missing"));
    const hook = mount({ engine, autoCheck: true });
    await settle();

    expect(hook.current.statuses).toEqual({ camera: "idle", microphone: "prePrompt" });
    expect(errors.containing('"native.camera"')).toHaveLength(1);
  });
});

describe("an entry", () => {
  it("asks once on a double tap, and hands the answer to every caller", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({ engine });
    await run(() => hook.current.request());

    const answers = await run(() => {
      const calls = [
        hook.current.handlers.camera?.request(),
        hook.current.handlers.camera?.request(),
      ];
      answer.resolve("granted");
      return Promise.all(calls);
    });

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(answers).toEqual(["granted", "granted"]);
    expect(hook.current.activePermission).toBe("microphone");
  });

  it("that turns out to be unavailable does not stop a sequential flow", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValueOnce("unavailable");
    const onDeny = vi.fn();
    const hook = mount({ engine, permissions: [entry("camera", { onDeny }), microphone] });
    await run(() => hook.current.request());

    await run(() => hook.current.handlers.camera?.request());

    expect(hook.current.statuses.camera).toBe("unavailable");
    expect(hook.current.activePermission).toBe("microphone");
    expect(onDeny).not.toHaveBeenCalled();
  });

  it("rests in blocked after a refusal in the iOS dialog", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const onBlock = vi.fn();
    const hook = mount({ engine, permissions: [entry("camera", { onBlock }), microphone] });
    await run(() => hook.current.request());

    await run(() => hook.current.handlers.camera?.request());

    expect(hook.current.statuses.camera).toBe("blocked");
    expect(hook.current.blockedPermissions).toEqual(["camera"]);
    expect(hook.current.activePermission).toBeNull();
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it.each(["sequential", "parallel"] as const)(
    "keeps its turn while it offers Settings instead of a dialog (%s)",
    async (strategy) => {
      useAndroid();
      const engine = createEngine();
      engine.request.mockResolvedValue("blocked");
      const hook = mount({ engine, strategy });
      await run(() => hook.current.request());

      await run(() => hook.current.handlers.camera?.request());
      expect(hook.current.statuses.camera).toBe("blockedPrompt");
      expect(hook.current.activePermission).toBe("camera");

      act(() => hook.current.handlers.camera?.dismissBlocked());
      expect(hook.current.activePermission).toBe("microphone");
    },
  );

  it("can open Settings from a row that is not showing the blocked prompt", async () => {
    const statuses: Record<string, PermissionStatus> = { "native.camera": "blocked" };
    const engine = reporting(statuses);
    const onSettingsReturn = vi.fn();
    const hook = mount({
      engine,
      strategy: "parallel",
      permissions: [entry("camera", { onSettingsReturn }), microphone],
    });
    await run(() => hook.current.request());
    act(() => hook.current.handlers.camera?.dismissBlocked());
    expect(hook.current.statuses.camera).toBe("denied");

    await run(() => hook.current.handlers.camera?.openSettings());
    statuses["native.camera"] = "granted";
    await leaveAndReturn();

    expect(hook.current.statuses.camera).toBe("granted");
    expect(hook.current.activePermission).toBe("microphone");
    expect(onSettingsReturn.mock.calls).toEqual([[true]]);
  });

  it("moves the flow on when access was given in Settings", async () => {
    const statuses: Record<string, PermissionStatus> = { "native.camera": "blocked" };
    const engine = reporting(statuses);
    const hook = mount({ engine });
    await run(() => hook.current.request());
    await run(() => hook.current.handlers.camera?.openSettings());
    expect(hook.current.statuses.camera).toBe("openingSettings");
    await leaveAndReturn();
    expect(hook.current.statuses.camera).toBe("blockedPrompt");
    expect(hook.current.activePermission).toBe("camera");

    await run(() => hook.current.handlers.camera?.openSettings());
    statuses["native.camera"] = "granted";
    await leaveAndReturn();

    expect(hook.current.statuses.camera).toBe("granted");
    expect(hook.current.activePermission).toBe("microphone");
  });
});

describe("resume()", () => {
  it("reopens the pre-prompt of a refused permission", async () => {
    useAndroid();
    const engine = createEngine();
    engine.request.mockResolvedValue("denied");
    const hook = mount({ engine });
    await run(() => hook.current.request());
    await run(() => hook.current.handlers.camera?.request());
    expect(hook.current.statuses.camera).toBe("denied");

    act(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("camera");
    expect(hook.current.statuses.camera).toBe("prePrompt");
  });

  it("reopens the blocked prompt of a blocked permission", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const hook = mount({ engine });
    await run(() => hook.current.request());
    await run(() => hook.current.handlers.camera?.request());

    act(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("camera");
    expect(hook.current.statuses.camera).toBe("blockedPrompt");
  });

  it("skips permissions the device does not have", async () => {
    const engine = reporting({ "native.camera": "unavailable" });
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => hook.current.handlers.microphone?.dismiss());

    act(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("microphone");
  });

  it("checks a permission whose status is not known yet", async () => {
    const engine = reporting({ "native.camera": "granted" });
    const hook = mount({ engine });

    await run(() => hook.current.resume());

    expect(hook.current.statuses).toEqual({ camera: "granted", microphone: "prePrompt" });
    expect(hook.current.activePermission).toBe("microphone");
  });
});

describe("a permission that another component uses too", () => {
  it("moves the flow on once access exists", async () => {
    const engine = createEngine();
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: camera.permission,
      engine,
    });
    const hook = mount({ engine });
    await run(() => hook.current.request());
    expect(hook.current.activePermission).toBe("camera");

    await run(() => single.current.request());

    expect(hook.current.statuses.camera).toBe("granted");
    expect(hook.current.activePermission).toBe("microphone");
  });

  it("stays in the queue when only its status became known there", async () => {
    const engine = createEngine();
    const hook = mount({ engine });
    await run(() => hook.current.resume());
    expect(hook.current.activePermission).toBe("camera");

    mountHook(usePermissionHandler, { ...prompts, permission: microphone.permission, engine });
    await settle();
    await run(() => hook.current.handlers.camera?.request());

    expect(hook.current.activePermission).toBe("microphone");
    expect(hook.current.statuses.microphone).toBe("prePrompt");
  });

  it("stops a sequential flow when it was refused there", async () => {
    const engine = createEngine();
    engine.request.mockResolvedValue("blocked");
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: camera.permission,
      engine,
    });
    const hook = mount({ engine });
    await run(() => hook.current.request());

    await run(() => single.current.request());

    expect(hook.current.statuses.camera).toBe("blocked");
    expect(hook.current.activePermission).toBeNull();
  });
});

describe("the list of permissions", () => {
  it("may change between renders", async () => {
    const engine = reporting({ "native.location": "granted" });
    const config = { engine, strategy: "sequential", autoCheck: true } as const;
    const hook = mount({ ...config, permissions: [camera] });
    await settle();

    hook.update({ ...config, permissions: [camera, entry("location")] });
    await settle();
    expect(hook.current.statuses).toEqual({ camera: "prePrompt", location: "granted" });

    hook.update({ ...config, permissions: [entry("location")] });
    await settle();
    expect(hook.current.statuses).toEqual({ location: "granted" });
    expect(hook.current.allGranted).toBe(true);
    expect(engine.check).toHaveBeenCalledTimes(2);
  });

  it("moves the flow on when the active entry disappears", async () => {
    const engine = createEngine();
    const config = { engine, strategy: "sequential", autoCheck: false } as const;
    const hook = mount({ ...config, permissions: [camera, microphone] });
    await run(() => hook.current.request());

    hook.update({ ...config, permissions: [microphone] });
    await settle();

    expect(hook.current.activePermission).toBe("microphone");
  });

  it("keeps the first of two entries with the same key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const engine = createEngine();
    mount({
      engine,
      autoCheck: true,
      permissions: [camera, { ...microphone, id: "camera" }],
    });
    await settle();

    expect(engine.check.mock.calls).toEqual([["native.camera"]]);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/duplicate entry keys detected: camera/);
    warn.mockRestore();
  });
});

describe("in StrictMode", () => {
  it("checks, asks and reports once per event", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const onAllGranted = vi.fn();
    const hook = mountHook(
      useMultiplePermissions,
      {
        engine,
        permissions: [entry("camera", { onGrant })],
        strategy: "sequential" as const,
        onAllGranted,
      },
      (child) => createElement(StrictMode, null, child),
    );
    await settle();

    await run(() => hook.current.request());
    await run(() => hook.current.handlers.camera?.request());

    expect(engine.request).toHaveBeenCalledTimes(1);
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(onAllGranted).toHaveBeenCalledTimes(1);
  });
});

describe("after reset()", () => {
  it("an answer that is still on its way changes nothing", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [camera], onAllGranted });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.camera?.request();
    });

    act(() => hook.current.reset());
    await run(() => answer.resolve("granted"));

    expect(hook.current.statuses).toEqual({ camera: "idle" });
    expect(hook.current.activePermission).toBeNull();
    expect(onAllGranted).not.toHaveBeenCalled();
  });
});
