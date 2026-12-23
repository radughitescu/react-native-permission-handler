import { describe, expect, it } from "vitest";
import { createTestingEngine } from "./testing";

describe("createTestingEngine", () => {
  it("check returns 'denied' by default for unseeded permissions", async () => {
    const engine = createTestingEngine();
    expect(await engine.check("camera")).toBe("denied");
  });

  it("request returns 'denied' by default for unseeded permissions (symmetric)", async () => {
    const engine = createTestingEngine();
    expect(await engine.request("camera")).toBe("denied");
  });

  it("grants unseeded permissions on request, until reset, when autoGrantUnset is true", async () => {
    const engine = createTestingEngine({ contacts: "blocked" }, { autoGrantUnset: true });
    expect(await engine.check("camera")).toBe("denied");

    expect(await engine.request("camera")).toBe("granted");
    expect(await engine.check("camera")).toBe("granted");
    expect(await engine.request("contacts")).toBe("blocked");

    engine.reset();
    expect(await engine.check("camera")).toBe("denied");
  });

  it("openSettings resolves without error", async () => {
    const engine = createTestingEngine();
    await expect(engine.openSettings()).resolves.toBeUndefined();
  });

  it("respects initial statuses for check", async () => {
    const engine = createTestingEngine({ camera: "granted", microphone: "blocked" });
    expect(await engine.check("camera")).toBe("granted");
    expect(await engine.check("microphone")).toBe("blocked");
  });

  it("request returns status from initial config", async () => {
    const engine = createTestingEngine({ camera: "blocked" });
    expect(await engine.request("camera")).toBe("blocked");
  });

  it("setStatus changes what check and request return", async () => {
    const engine = createTestingEngine();
    expect(await engine.check("camera")).toBe("denied");

    engine.setStatus("camera", "granted");
    expect(await engine.check("camera")).toBe("granted");
    expect(await engine.request("camera")).toBe("granted");
  });

  it("setAnswer decides how the user answers the next dialog", async () => {
    const engine = createTestingEngine({ camera: "denied" }, { autoGrantUnset: true });
    engine.setAnswer("camera", "blocked");
    engine.setAnswer("contacts", "limited");
    expect(await engine.check("camera")).toBe("denied");

    expect(await engine.request("camera")).toBe("blocked");
    expect(await engine.check("camera")).toBe("blocked");
    expect(await engine.request("contacts")).toBe("limited");

    engine.setStatus("camera", "granted");
    expect(await engine.request("camera")).toBe("granted");
  });

  it("setAnswer is forgotten after reset", async () => {
    const engine = createTestingEngine({ camera: "denied" });
    engine.setAnswer("camera", "granted");

    engine.reset();

    expect(await engine.request("camera")).toBe("denied");
  });

  it("tracks check and request calls in history", async () => {
    const engine = createTestingEngine();
    await engine.check("camera");
    await engine.request("microphone");
    await engine.check("location");

    expect(engine.getRequestHistory()).toEqual([
      { permission: "camera", method: "check" },
      { permission: "microphone", method: "request" },
      { permission: "location", method: "check" },
    ]);
  });

  it("tracks openSettings calls with the passed permission in history", async () => {
    const engine = createTestingEngine();
    await engine.openSettings("camera");
    await engine.openSettings();

    expect(engine.getRequestHistory()).toEqual([
      { permission: "camera", method: "openSettings" },
      { permission: "", method: "openSettings" },
    ]);
  });

  it("reset clears history and restores initial statuses", async () => {
    const engine = createTestingEngine({ camera: "denied" });

    engine.setStatus("camera", "granted");
    await engine.check("camera");
    expect(engine.getRequestHistory()).toHaveLength(1);
    expect(await engine.check("camera")).toBe("granted");

    engine.reset();
    expect(engine.getRequestHistory()).toEqual([]);
    expect(await engine.check("camera")).toBe("denied");
  });

  it("returns symmetric 'denied' defaults for permissions not in initial config", async () => {
    const engine = createTestingEngine({ camera: "granted" });
    expect(await engine.check("microphone")).toBe("denied");
    expect(await engine.request("microphone")).toBe("denied");
  });

  describe("requestFullAccess", () => {
    it("upgrades the permission to granted and records history", async () => {
      const engine = createTestingEngine({ photo: "limited" });

      const result = await engine.requestFullAccess("photo");

      expect(result).toBe("granted");
      expect(await engine.check("photo")).toBe("granted");
      expect(engine.getRequestHistory()).toContainEqual({
        permission: "photo",
        method: "requestFullAccess",
      });
    });

    it("honors fullAccessResult for simulating a kept limited selection", async () => {
      const engine = createTestingEngine({ photo: "limited" }, { fullAccessResult: "limited" });

      const result = await engine.requestFullAccess("photo");

      expect(result).toBe("limited");
      expect(await engine.check("photo")).toBe("limited");
    });
  });
});
