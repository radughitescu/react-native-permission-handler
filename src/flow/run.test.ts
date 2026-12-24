import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStep, resetHarness } from "../../test/harness";
import type { SystemStep } from "../system/system";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);

import { forgetEverything } from "./reset";
import { startRun } from "./run";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  forgetEverything();
  resetHarness();
  vi.useRealTimers();
});

function start(steps: readonly SystemStep[]): Promise<boolean> {
  return startRun({
    names: steps.map((step) => step.name),
    steps,
    slot: null,
    findPrompt: () => null,
    openSettings: () => {},
    isGone: () => false,
  }).result;
}

it("does not ask for what an earlier answer has given", async () => {
  const videos = createStep("videos", { asksFor: ["VIDEO", "SELECTED"] });
  const photos = createStep("photos", {
    asksFor: ["IMAGES", "SELECTED"],
    request: async () => {
      videos.check.mockResolvedValue("limited");
      return { status: "limited" };
    },
  });
  expect(await start([photos, videos])).toBe(true);
  expect(videos.request).not.toHaveBeenCalled();
});

it("asks once for each permission, also when their checks know nothing of the answers", async () => {
  const requests: string[] = [];
  const steps = ["own:health", "own:music"].map((id) =>
    createStep(id, {
      check: async () => "denied",
      request: async () => {
        requests.push(id);
        return { status: requests.length > 4 ? "unavailable" : "granted" };
      },
    }),
  );
  expect(await start(steps)).toBe(true);
  expect(requests).toEqual(["own:health", "own:music"]);
});

it("ends without access when everything is forgotten while it waits in line", async () => {
  void start([createStep("own:health", { request: () => new Promise(() => {}) })]);
  const second = start([createStep("camera")]);
  await vi.advanceTimersByTimeAsync(0);
  forgetEverything();
  expect(await second).toBe(false);
});
