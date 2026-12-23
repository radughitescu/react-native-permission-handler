import { describe, expect, it, vi } from "vitest";
import type { PermissionEngine } from "../types";

const autoEngine: PermissionEngine = {
  check: vi.fn().mockResolvedValue("granted"),
  request: vi.fn().mockResolvedValue("granted"),
  openSettings: vi.fn().mockResolvedValue(undefined),
};

vi.mock("./auto", () => ({ getAutoEngine: () => autoEngine }));

import { getDefaultEngine, setDefaultEngine } from "./resolve";
import { resolveEngine } from "./use-engine";

describe("resolveEngine", () => {
  it("uses config engine when provided", () => {
    const configEngine: PermissionEngine = {
      check: vi.fn(),
      request: vi.fn(),
      openSettings: vi.fn(),
    };

    expect(resolveEngine(configEngine)).toBe(configEngine);
  });

  it("uses the automatic engine when nothing is configured", () => {
    expect(resolveEngine(undefined)).toBe(autoEngine);
  });
});

describe("setDefaultEngine / getDefaultEngine", () => {
  it("stores and retrieves a default engine", () => {
    const engine: PermissionEngine = {
      check: vi.fn(),
      request: vi.fn(),
      openSettings: vi.fn(),
    };

    setDefaultEngine(engine);
    expect(getDefaultEngine()).toBe(engine);
  });

  it("resolveEngine uses global default over the automatic engine", () => {
    const globalEngine: PermissionEngine = {
      check: vi.fn(),
      request: vi.fn(),
      openSettings: vi.fn(),
    };

    setDefaultEngine(globalEngine);
    expect(resolveEngine(undefined)).toBe(globalEngine);
  });

  it("config engine takes priority over global default", () => {
    const globalEngine: PermissionEngine = {
      check: vi.fn(),
      request: vi.fn(),
      openSettings: vi.fn(),
    };
    const configEngine: PermissionEngine = {
      check: vi.fn(),
      request: vi.fn(),
      openSettings: vi.fn(),
    };

    setDefaultEngine(globalEngine);
    expect(resolveEngine(configEngine)).toBe(configEngine);
  });
});
