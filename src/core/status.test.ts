import { describe, expect, it } from "vitest";
import { combineStatuses, hasAccess } from "./status";

describe("hasAccess", () => {
  it.each(["granted", "limited"] as const)("is true for %s", (status) => {
    expect(hasAccess(status)).toBe(true);
  });

  it.each(["unknown", "denied", "blocked", "unavailable"] as const)("is false for %s", (status) => {
    expect(hasAccess(status)).toBe(false);
  });
});

describe("combineStatuses", () => {
  it("is granted only when everything is granted", () => {
    expect(combineStatuses(["granted", "granted"])).toBe("granted");
    expect(combineStatuses(["granted", "limited"])).toBe("limited");
  });

  it.each([
    [["limited", "denied"], "denied"],
    [["denied", "blocked", "granted"], "blocked"],
    [["blocked", "unavailable"], "unavailable"],
    [["unavailable", "unknown"], "unknown"],
  ] as const)("reports what stands in the way of %j", (statuses, expected) => {
    expect(combineStatuses(statuses)).toBe(expected);
    expect(combineStatuses([...statuses].reverse())).toBe(expected);
  });

  it("never grants an empty list", () => {
    expect(combineStatuses([])).toBe("unknown");
  });
});
