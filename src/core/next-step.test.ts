import { describe, expect, it } from "vitest";
import { type Condition, nextStep } from "./next-step";

const stepFor = (conditions: Condition[], showsPrePrompt = true) =>
  nextStep(conditions, showsPrePrompt);

describe("nextStep", () => {
  it("ends with access when everything is granted", () => {
    expect(stepFor(["granted", "granted"])).toEqual({ type: "done", isGranted: true });
  });

  it("ends without access when one permission is unavailable", () => {
    expect(stepFor(["granted", "blocked", "unavailable"])).toEqual({
      type: "done",
      isGranted: false,
    });
  });

  it("shows the blocked prompt before it asks for anything else", () => {
    expect(stepFor(["askable", "doubtful", "blocked"])).toEqual({ type: "blockedPrompt" });
  });

  it("asks for a doubtful permission first, without a pre-prompt", () => {
    expect(stepFor(["askable", "doubtful"])).toEqual({ type: "ask", index: 1 });
  });

  it("shows the pre-prompt before the first dialog", () => {
    expect(stepFor(["granted", "askable"])).toEqual({ type: "prePrompt" });
  });

  it("asks for the first missing permission when no pre-prompt is left to show", () => {
    expect(stepFor(["granted", "askable", "askable"], false)).toEqual({ type: "ask", index: 1 });
  });

  it("does not grant an empty list", () => {
    expect(stepFor([])).toEqual({ type: "done", isGranted: false });
  });
});
