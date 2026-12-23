import { StrictMode, createElement } from "react";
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
  resetHarness,
  run,
  settle,
  spyOnErrors,
  useAndroid,
} from "../../test/harness";
import type { MultiPermissionEntry, MultiplePermissionsConfig, PermissionStatus } from "../types";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../engines/auto", async () => (await import("../../test/harness")).autoEngine);

import { createMultiPermissionFlow } from "./multi-permission-flow";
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
  vi.useRealTimers();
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

  it.each(["request", "openSettings"] as const)(
    "fires when %s() of an entry gives the last missing access, without a run",
    async (action) => {
      const statuses: Record<string, PermissionStatus> = {
        "native.camera": "granted",
        "native.microphone": "blocked",
      };
      const engine = reporting(statuses);
      const onAllGranted = vi.fn();
      const hook = mount({ engine, autoCheck: true, onAllGranted });
      await settle();

      statuses["native.microphone"] = "granted";
      await run(() => hook.current.handlers.microphone?.[action]());
      await leaveAndReturn();

      expect(hook.current.allGranted).toBe(true);
      expect(onAllGranted).toHaveBeenCalledTimes(1);
    },
  );

  it("stays silent after a visit to Settings that changed nothing", async () => {
    const engine = reporting({ "native.camera": "granted", "native.microphone": "granted" });
    const onAllGranted = vi.fn();
    const hook = mount({ engine, autoCheck: true, onAllGranted });
    await settle();

    await run(() => hook.current.handlers.camera?.openSettings());
    await leaveAndReturn();

    expect(onAllGranted).not.toHaveBeenCalled();
  });

  it("fires once when another component notices the access from Settings first", async () => {
    const statuses: Record<string, PermissionStatus> = {
      "native.camera": "granted",
      "native.microphone": "blocked",
    };
    const engine = reporting(statuses);
    mountHook(usePermissionHandler, {
      ...prompts,
      permission: microphone.permission,
      engine,
      recheckOnForeground: true,
    });
    const onAllGranted = vi.fn();
    const hook = mount({ engine, onAllGranted });
    await run(() => hook.current.request());
    await run(() => hook.current.handlers.microphone?.openSettings());
    statuses["native.microphone"] = "granted";

    await leaveAndReturn();

    expect(onAllGranted).toHaveBeenCalledTimes(1);
  });

  it.each(["run", "handler", "Settings"] as const)(
    "fires once, after the callbacks of the entries, for two entries with one permission (%s)",
    async (way) => {
      let status: PermissionStatus = way === "Settings" ? "blocked" : "denied";
      const engine = createEngine();
      engine.check.mockImplementation(async () => status);
      engine.request.mockImplementation(async () => {
        status = "granted";
        return status;
      });
      const calls: string[] = [];
      const hook = mount({
        engine,
        permissions: ["voice", "speech"].map((id) =>
          entry(id, { permission: "native.shared", onGrant: () => calls.push(id) }),
        ),
        autoCheck: true,
        onAllGranted: () => calls.push("all"),
      });
      await settle();

      if (way !== "handler") await run(() => hook.current.request());
      if (way !== "Settings") {
        await run(() => hook.current.handlers.voice?.request());
      } else {
        await run(() => hook.current.handlers.voice?.openSettings());
        status = "granted";
        await leaveAndReturn();
      }

      expect(calls).toEqual(["voice", "speech", "all"]);
      expect(hook.current.activePermission).toBeNull();
    },
  );

  it("fires once when a button gives access to entries that were never checked", async () => {
    const engine = createEngine();
    const onAllGranted = vi.fn();
    const hook = mount({
      engine,
      permissions: ["voice", "speech"].map((id) => entry(id, { permission: "native.shared" })),
      onAllGranted,
    });

    await run(() => hook.current.handlers.voice?.request());

    expect(hook.current.allGranted).toBe(true);
    expect(onAllGranted).toHaveBeenCalledTimes(1);
  });

  it.each(["ios", "android"])(
    "fires when another component asks together with it (%s)",
    async (os) => {
      if (os === "android") useAndroid();
      const answer = deferred<PermissionStatus>();
      const engine = createEngine();
      engine.request.mockReturnValue(answer.promise);
      const onAllGranted = vi.fn();
      const single = mountHook(usePermissionHandler, {
        ...prompts,
        permission: camera.permission,
        engine,
        autoCheck: false,
      });
      const hook = mount({ engine, permissions: [camera], onAllGranted });
      await run(() => {
        void single.current.request();
        void hook.current.handlers.camera?.request();
      });

      await run(() => answer.resolve("granted"));

      expect(hook.current.allGranted).toBe(true);
      expect(onAllGranted).toHaveBeenCalledTimes(1);
    },
  );

  it("stays silent when a run finds that access is gone while another component asks", async () => {
    const engine = createEngine();
    engine.check.mockResolvedValue("granted");
    engine.request.mockReturnValue(new Promise(() => {}));
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [camera], autoCheck: true, onAllGranted });
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: camera.permission,
      engine,
      autoCheck: false,
    });
    await settle();
    engine.check.mockResolvedValue("denied");
    act(() => {
      void single.current.request();
    });
    await settle();

    await run(() => hook.current.request());

    expect(onAllGranted).not.toHaveBeenCalled();
    expect(hook.current.statuses.camera).toBe("prePrompt");
  });

  it.each([
    ["finds no access", () => Promise.resolve<PermissionStatus>("denied")],
    ["fails", () => Promise.reject(new Error("busy"))],
  ])("fires when the check on mount finds access after the check of a run %s", async (_, check) => {
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(slow.promise).mockImplementation(check);
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [camera], autoCheck: true, onAllGranted });
    await run(() => hook.current.request());
    expect(hook.current.activePermission).toBe("camera");

    await run(() => slow.resolve("granted"));

    expect(hook.current.statuses).toEqual({ camera: "granted" });
    expect(hook.current.activePermission).toBeNull();
    expect(onAllGranted).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the request of an entry finds that no access was missing", async () => {
    const engine = reporting({ "native.camera": "granted", "native.microphone": "granted" });
    const onAllGranted = vi.fn();
    const hook = mount({ engine, autoCheck: true, onAllGranted });
    await settle();

    await run(() => hook.current.handlers.camera?.request());

    expect(onAllGranted).not.toHaveBeenCalled();
  });

  it("stays silent when limited access becomes full access", async () => {
    const statuses: Record<string, PermissionStatus> = {
      "native.camera": "granted",
      "native.microphone": "limited",
    };
    const engine = reporting(statuses);
    const onAllGranted = vi.fn();
    const hook = mount({ engine, autoCheck: true, onAllGranted });
    await settle();

    await run(() => hook.current.handlers.microphone?.openSettings());
    statuses["native.microphone"] = "granted";
    await leaveAndReturn();

    expect(hook.current.statuses.microphone).toBe("granted");
    expect(onAllGranted).not.toHaveBeenCalled();
  });

  it("fires again when access that was lost comes back", async () => {
    const statuses: Record<string, PermissionStatus> = { "native.camera": "granted" };
    const engine = reporting(statuses);
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [camera], onAllGranted });
    await run(() => hook.current.handlers.camera?.request());
    expect(onAllGranted).toHaveBeenCalledTimes(1);
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: camera.permission,
      engine,
    });
    statuses["native.camera"] = "denied";
    await run(() => single.current.check());
    expect(hook.current.allGranted).toBe(false);

    await run(() => hook.current.handlers.camera?.request());

    expect(onAllGranted).toHaveBeenCalledTimes(2);
  });

  it("fires for access that arrives after a timeout", async () => {
    vi.useFakeTimers();
    useAndroid(36);
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const onGrant = vi.fn();
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [entry("camera", { onGrant })], onAllGranted });
    act(() => {
      void hook.current.handlers.camera?.request();
    });
    await run(() => vi.advanceTimersByTimeAsync(5_000));
    expect(hook.current.statuses.camera).toBe("blockedPrompt");

    await run(() => answer.resolve("granted"));

    expect([onGrant.mock.calls.length, onAllGranted.mock.calls.length]).toEqual([1, 1]);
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

describe("onGrant of an entry", () => {
  const twoOnOne = (first: () => void, second: () => void) => [
    entry("scan", { permission: "native.shared", onGrant: first }),
    entry("photo", { permission: "native.shared", onGrant: second }),
  ];

  it("runs once per run, also for two entries with one permission", async () => {
    const engine = reporting({ "native.shared": "granted" });
    const first = vi.fn();
    const second = vi.fn();
    const hook = mount({ engine, permissions: twoOnOne(first, second) });

    await run(() => hook.current.request());

    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
  });

  it("stays silent on mount, also for two entries with one permission", async () => {
    const engine = reporting({ "native.shared": "granted" });
    const first = vi.fn();
    const second = vi.fn();
    mount({ engine, autoCheck: true, permissions: twoOnOne(first, second) });
    await settle();

    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 0]);
  });

  it("stays silent when another component checks access that is not new", async () => {
    const engine = reporting({ "native.camera": "granted" });
    const onGrant = vi.fn();
    mount({ engine, autoCheck: true, permissions: [entry("camera", { onGrant })] });
    await settle();

    mountHook(usePermissionHandler, { ...prompts, permission: camera.permission, engine });
    await settle();

    expect(onGrant).not.toHaveBeenCalled();
  });

  it("runs in a run that starts before the check on mount has ended", async () => {
    const engine = reporting({ "native.camera": "granted" });
    const onGrant = vi.fn();
    const hook = mount({ engine, autoCheck: true, permissions: [entry("camera", { onGrant })] });

    await run(() => hook.current.request());

    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("that throws does not lock the flow", async () => {
    const rejections = catchRejections();
    const failure = new Error("Bug in the app");
    const onGrant = () => {
      throw failure;
    };
    const engine = reporting({ "native.camera": "granted" });
    const hook = mount({ engine, permissions: [entry("camera", { onGrant }), microphone] });

    await run(() => hook.current.request());

    expect(hook.current.activePermission).toBe("microphone");
    await nextTask();
    rejections.restore();
    expect(rejections.errors).toEqual([failure]);
  });
});

describe("a run", () => {
  it("is not stopped by an entry that had its turn", async () => {
    const engine = reporting({ "native.camera": "blocked" });
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => hook.current.handlers.camera?.dismissBlocked());
    expect(hook.current.activePermission).toBe("microphone");

    await run(() => hook.current.handlers.camera?.openSettings());
    await leaveAndReturn();

    expect(hook.current.activePermission).toBe("microphone");
  });

  it("starts once, also when an entry is answered while it reads the statuses", async () => {
    const location = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockImplementation((permission) =>
      permission === "native.location" ? location.promise : Promise.resolve("denied"),
    );
    const hook = mount({ engine, permissions: [camera, microphone, entry("location")] });
    act(() => {
      void hook.current.request();
    });
    await settle();
    await run(() => hook.current.handlers.camera?.request());

    await run(() => location.resolve("denied"));
    expect(hook.current.activePermission).toBe("microphone");
    engine.check.mockClear();
    await run(() => hook.current.request());

    expect(engine.check).not.toHaveBeenCalled();
  });

  it("goes on without an entry whose check gets no answer", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(new Promise(() => {}));
    const hook = mount({ engine });
    act(() => {
      void hook.current.request();
    });

    await run(() => vi.advanceTimersByTimeAsync(5_000));

    expect(hook.current.statuses.camera).toBe("idle");
    expect(hook.current.activePermission).toBe("microphone");
  });

  it.each(["ios", "android"])("starts again after a request without an answer (%s)", async (os) => {
    vi.useFakeTimers();
    if (os === "android") useAndroid(34);
    const engine = createEngine();
    engine.request.mockReturnValueOnce(new Promise(() => {}));
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.camera?.request();
    });
    await run(() => vi.advanceTimersByTimeAsync(4_999));
    await run(() => hook.current.request());
    expect(hook.current.statuses.camera).toBe("requesting");
    await run(() => vi.advanceTimersByTimeAsync(1));

    await run(() => hook.current.request());

    expect(hook.current.activePermission).toBe("camera");
    expect(hook.current.statuses.camera).toBe("prePrompt");
    await run(() => hook.current.handlers.camera?.request());
    expect(hook.current.activePermission).toBe("microphone");
  });

  it.each([true, false])(
    "asks for an entry that was added when it started (autoCheck: %s)",
    async (autoCheck) => {
      const engine = reporting({ "native.microphone": "granted" });
      const config = { engine, strategy: "sequential", autoCheck } as const;
      const hook = mountHook(useMultiplePermissions, { ...config, permissions: [microphone] });
      await settle();

      await act(async () => {
        void hook.current.request();
        hook.update({ ...config, permissions: [microphone, camera] });
      });

      expect(hook.current.activePermission).toBe("camera");
      expect(hook.current.statuses.camera).toBe("prePrompt");
    },
  );

  it.each([
    ["ios", "blocked", "photos"],
    ["ios", "blocked", "videos"],
    ["android", "denied", "photos"],
    ["android", "denied", "videos"],
  ] as const)(
    "asks once for two entries with one permission (%s, %s, %s)",
    async (os, refusal, asked) => {
      if (os === "android") useAndroid();
      const engine = createEngine();
      engine.request.mockImplementation(async () => {
        engine.check.mockResolvedValue(refusal);
        return refusal;
      });
      const hook = mount({
        engine,
        strategy: "parallel",
        permissions: [
          entry("photos", { permission: "native.library" }),
          entry("videos", { permission: "native.library" }),
          microphone,
        ],
      });
      await run(() => hook.current.request());

      await run(() => hook.current.handlers[asked]?.request());

      expect(hook.current.statuses).toEqual({
        photos: refusal,
        videos: refusal,
        microphone: "prePrompt",
      });
      expect(hook.current.activePermission).toBe("microphone");
    },
  );

  describe.each(["sequential", "parallel"] as const)(
    "while it reads the statuses (%s)",
    (strategy) => {
      const open = strategy === "parallel" ? "microphone" : null;

      async function startWithSlowCheck(engine = createEngine()) {
        const slow = deferred<PermissionStatus>();
        engine.check.mockImplementation(async (permission) =>
          permission === "native.microphone" ? slow.promise : "denied",
        );
        const hook = mount({ engine, strategy });
        await run(() => {
          void hook.current.request();
        });
        return { hook, finish: () => run(() => slow.resolve("denied")) };
      }

      it("takes a refusal as the answer of that entry", async () => {
        useAndroid();
        const engine = createEngine();
        engine.request.mockResolvedValue("denied");
        const { hook, finish } = await startWithSlowCheck(engine);

        await run(() => hook.current.handlers.camera?.request());
        expect(hook.current.activePermission).toBeNull();
        await finish();

        expect(hook.current.statuses.camera).toBe("denied");
        expect(hook.current.activePermission).toBe(open);
      });

      it("does not open a prompt again that the user has closed", async () => {
        const { hook, finish } = await startWithSlowCheck();

        await run(() => hook.current.handlers.camera?.dismiss());
        expect(hook.current.activePermission).toBeNull();
        await finish();

        expect(hook.current.statuses.camera).toBe("denied");
        expect(hook.current.activePermission).toBe(open);
      });

      it("goes on after a grant", async () => {
        const engine = createEngine();
        engine.request.mockResolvedValue("granted");
        const { hook, finish } = await startWithSlowCheck(engine);

        await run(() => hook.current.handlers.camera?.request());
        expect(hook.current.activePermission).toBeNull();
        await finish();

        expect(hook.current.statuses.camera).toBe("granted");
        expect(hook.current.activePermission).toBe("microphone");
      });
    },
  );

  it("leaves the active entry alone when a waiting one gets access elsewhere", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.request.mockReturnValueOnce(new Promise(() => {}));
    const hook = mount({ engine });
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: microphone.permission,
      engine,
      autoCheck: false,
    });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.camera?.request();
    });
    await run(() => vi.advanceTimersByTimeAsync(5_000));

    await run(() => single.current.request());

    expect(hook.current.statuses).toEqual({ camera: "requesting", microphone: "granted" });
    expect(hook.current.activePermission).toBe("camera");
  });

  it("survives a debug function that throws", async () => {
    const rejections = catchRejections();
    const engine = createEngine();
    const debug = () => {
      throw new Error("Bug in the app");
    };
    const hook = mount({ engine, debug });

    await run(() => hook.current.request());

    expect(hook.current.activePermission).toBe("camera");
    await nextTask();
    rejections.restore();
  });

  it("does not start after unmount", async () => {
    const engine = createEngine();
    const onGrant = vi.fn();
    const hook = mount({ engine, permissions: [entry("camera", { onGrant })] });
    const { request, resume } = hook.current;
    hook.unmount();

    await run(() => request());
    await run(() => resume());

    expect(engine.check).not.toHaveBeenCalled();
    const other = mountHook(usePermissionHandler, {
      ...prompts,
      permission: camera.permission,
      engine,
    });
    await run(() => other.current.request());
    expect(onGrant).not.toHaveBeenCalled();
  });
});

describe("a component that is hidden and shown again", () => {
  const connect = (options: Partial<MultiplePermissionsConfig> = {}) => {
    const engine = createEngine();
    const config = {
      engine,
      permissions: [camera, microphone],
      strategy: "sequential" as const,
      ...options,
    };
    const flow = createMultiPermissionFlow(config.permissions, () => config);
    flow.syncEntries();
    return { engine, flow };
  };

  it("goes on with its run", async () => {
    const { flow } = connect();
    await flow.request();

    flow.disconnect();
    flow.syncEntries();
    await settle();
    expect(flow.getSnapshot().activePermission).toBe("camera");
    expect(flow.getSnapshot().statuses.camera).toBe("prePrompt");
    await flow.actionsFor("camera").request();

    expect(flow.getSnapshot().activePermission).toBe("microphone");
  });

  it("moves on when the active entry got access in the meantime", async () => {
    const { engine, flow } = connect();
    await flow.request();

    flow.disconnect();
    engine.check.mockImplementation(async (permission) =>
      permission === "native.camera" ? "granted" : "denied",
    );
    flow.syncEntries();
    await settle();

    expect(flow.getSnapshot().statuses.camera).toBe("granted");
    expect(flow.getSnapshot().activePermission).toBe("microphone");
  });

  it("can start a run after it was hidden during the start of one", async () => {
    const early = deferred<PermissionStatus>();
    const { engine, flow } = connect({ autoCheck: false });
    engine.check.mockReturnValueOnce(early.promise);
    const interrupted = flow.request();
    flow.disconnect();
    flow.syncEntries();
    early.resolve("denied");
    await interrupted;
    expect(flow.getSnapshot().activePermission).toBeNull();

    await flow.request();

    expect(flow.getSnapshot().activePermission).toBe("camera");
  });

  it("keeps showing access that exists", async () => {
    const { engine, flow } = connect();
    engine.check.mockResolvedValue("granted");
    await flow.request();
    const seen: string[] = [];
    flow.subscribe(() => seen.push(...Object.values(flow.getSnapshot().statuses)));

    flow.disconnect();
    flow.syncEntries();
    await settle();

    expect(seen.filter((state) => state !== "granted")).toEqual([]);
  });

  it.skipIf(!hasActivity)("goes on with its run inside <Activity>", async () => {
    const engine = createEngine();
    const latest: { hook?: ReturnType<typeof useMultiplePermissions> } = {};
    function Host() {
      latest.hook = useMultiplePermissions({
        engine,
        permissions: [camera, microphone],
        strategy: "sequential",
      });
      return null;
    }
    const { hide, show } = mountInActivity(createElement(Host));
    await settle();
    await run(() => latest.hook?.request());

    await hide();
    await show();
    await settle();
    expect(latest.hook?.activePermission).toBe("camera");
    await run(() => latest.hook?.handlers.camera?.request());

    expect(latest.hook?.activePermission).toBe("microphone");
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

  it.each(["request", "resume"] as const)(
    "of the check on mount, after the check of a run, does not lock %s()",
    async (start) => {
      let fail: (error: Error) => void = () => {};
      const slow = new Promise<PermissionStatus>((_, reject) => {
        fail = reject;
      });
      const engine = createEngine();
      engine.check.mockReturnValueOnce(slow).mockRejectedValue(new Error("busy"));
      const hook = mount({ engine, permissions: [camera], autoCheck: true });
      await run(() => hook.current[start]());
      await run(() => fail(new Error("busy")));
      expect(hook.current.statuses).toEqual({ camera: "idle" });
      expect(hook.current.activePermission).toBeNull();

      engine.check.mockResolvedValue("denied");
      await run(() => hook.current[start]());

      expect(hook.current.activePermission).toBe("camera");
      expect(hook.current.statuses).toEqual({ camera: "prePrompt" });
    },
  );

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

  it("offers the dialog again on Android after the user only closed it", async () => {
    vi.useFakeTimers();
    useAndroid();
    const engine = createEngine();
    engine.request.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve("blocked"), 1_500)),
    );
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.camera?.request();
    });
    await run(() => vi.advanceTimersByTimeAsync(1_500));
    expect(hook.current.statuses.camera).toBe("blocked");

    await run(() => hook.current.resume());

    expect(hook.current.statuses.camera).toBe("prePrompt");
  });

  it("skips permissions the device does not have", async () => {
    const engine = reporting({ "native.camera": "unavailable" });
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => hook.current.handlers.microphone?.dismiss());

    act(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("microphone");
  });

  it("does nothing while request() still reads the statuses", async () => {
    const slow = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.check.mockReturnValueOnce(slow.promise).mockResolvedValue("granted");
    const onAllGranted = vi.fn();
    const hook = mount({ engine, permissions: [camera], onAllGranted });
    await run(() => {
      void hook.current.request();
      hook.current.resume();
    });

    await run(() => slow.resolve("granted"));

    expect(engine.check).toHaveBeenCalledTimes(1);
    expect(onAllGranted).toHaveBeenCalledTimes(1);
  });

  it("goes on after a request without an answer", async () => {
    vi.useFakeTimers();
    const engine = createEngine();
    engine.request.mockReturnValueOnce(new Promise(() => {}));
    const hook = mount({ engine });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.camera?.request();
    });
    await run(() => vi.advanceTimersByTimeAsync(5_000));

    await run(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("camera");
    expect(hook.current.statuses.camera).toBe("prePrompt");
  });

  it("opens a prompt after a request that failed before any check", async () => {
    useAndroid();
    const engine = createEngine();
    engine.request.mockRejectedValueOnce(new Error("no activity"));
    const hook = mount({ engine });
    await run(() => hook.current.handlers.camera?.request());
    expect(hook.current.statuses.camera).toBe("denied");

    await run(() => hook.current.resume());

    expect(hook.current.activePermission).toBe("camera");
    expect(hook.current.statuses.camera).toBe("prePrompt");
  });

  it("skips an entry that was refused elsewhere before its first check", async () => {
    const engine = createEngine();
    engine.request.mockImplementation(async (permission) =>
      permission === "native.microphone" ? "blocked" : "granted",
    );
    const hook = mount({ engine });
    const single = mountHook(usePermissionHandler, {
      ...prompts,
      permission: microphone.permission,
      engine,
      autoCheck: false,
    });
    await run(() => hook.current.resume());
    expect(hook.current.activePermission).toBe("camera");
    await run(() => single.current.request());

    await run(() => hook.current.handlers.camera?.request());

    expect(hook.current.activePermission).toBeNull();
    expect(hook.current.statuses.microphone).toBe("idle");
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

  it("asks for the new permission of the active entry", async () => {
    const engine = createEngine();
    const config = { engine, strategy: "sequential", autoCheck: false } as const;
    const hook = mount({ ...config, permissions: [entry("location"), microphone] });
    await run(() => hook.current.request());

    const location = entry("location", { permission: "native.location.always" });
    hook.update({ ...config, permissions: [location, microphone] });
    await settle();

    expect(hook.current.statuses.location).toBe("prePrompt");
    expect(hook.current.activePermission).toBe("location");
  });

  it("moves the flow on when the active entry already has its new permission", async () => {
    const engine = reporting({ "native.location.always": "granted" });
    const config = { engine, strategy: "sequential", autoCheck: true } as const;
    const hook = mount({ ...config, permissions: [entry("location"), microphone] });
    await run(() => hook.current.request());

    const onGrant = vi.fn();
    const location = entry("location", { permission: "native.location.always", onGrant });
    hook.update({ ...config, permissions: [location, microphone] });
    await settle();

    expect(hook.current.statuses.location).toBe("granted");
    expect(hook.current.activePermission).toBe("microphone");
    expect(onGrant).toHaveBeenCalledTimes(1);
  });

  it("skips a waiting entry whose new permission is already granted", async () => {
    const engine = reporting({ "native.location.always": "granted" });
    const config = { engine, strategy: "sequential", autoCheck: true } as const;
    const last = entry("contacts");
    const hook = mount({ ...config, permissions: [camera, entry("location"), last] });
    await run(() => hook.current.request());

    const location = entry("location", { permission: "native.location.always" });
    hook.update({ ...config, permissions: [camera, location, last] });
    await settle();
    await run(() => hook.current.handlers.camera?.request());

    expect(hook.current.activePermission).toBe("contacts");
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
  it("runs no onGrant on mount", async () => {
    const engine = reporting({ "native.camera": "granted" });
    const onGrant = vi.fn();
    mountHook(
      useMultiplePermissions,
      { engine, permissions: [entry("camera", { onGrant })], strategy: "sequential" as const },
      (child) => createElement(StrictMode, null, child),
    );
    await settle();

    expect(onGrant).not.toHaveBeenCalled();
  });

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
    await settle();
    expect(engine.request).toHaveBeenCalledTimes(1);

    act(() => hook.current.reset());
    await run(() => answer.resolve("granted"));

    expect(hook.current.statuses).toEqual({ camera: "idle" });
    expect(hook.current.activePermission).toBeNull();
    expect(onAllGranted).not.toHaveBeenCalled();
  });

  it("an answer that is still on its way changes no entry with the same permission", async () => {
    const answer = deferred<PermissionStatus>();
    const engine = createEngine();
    engine.request.mockReturnValue(answer.promise);
    const hook = mount({
      engine,
      permissions: [
        { ...camera, id: "photos" },
        { ...camera, id: "videos" },
      ],
    });
    await run(() => hook.current.request());
    act(() => {
      void hook.current.handlers.photos?.request();
    });
    await settle();
    expect(engine.request).toHaveBeenCalledTimes(1);

    act(() => hook.current.reset());
    await run(() => answer.resolve("granted"));

    expect(hook.current.statuses).toEqual({ photos: "idle", videos: "idle" });
  });
});
