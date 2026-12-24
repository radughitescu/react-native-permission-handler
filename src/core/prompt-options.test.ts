import { describe, expect, it, vi } from "vitest";
import type { PermissionOptions, PermissionsConfig } from "../types";
import { resolvePrompt } from "./prompt-options";

const TEXTS = { title: "Scan codes", message: "The camera reads the code." };
const render = () => null;
const permissions = ["camera"];

function prePrompt(
  own?: PermissionOptions["prePrompt"],
  shared?: PermissionsConfig["prePrompt"],
  os = "android",
) {
  return resolvePrompt("prePrompt", own, shared, { permissions, steps: permissions, os });
}

function blockedPrompt(
  own?: PermissionOptions["blockedPrompt"],
  shared?: PermissionsConfig["blockedPrompt"],
  permissions: readonly string[] = ["camera"],
  steps = permissions,
) {
  return resolvePrompt("blockedPrompt", own, shared, { permissions, steps, os: "ios" });
}

describe("the pre-prompt", () => {
  it("is off without options", () => {
    expect(prePrompt()).toBeNull();
  });

  it("opens with a title and a message", () => {
    expect(prePrompt(TEXTS)).toEqual({
      ...TEXTS,
      permissions,
      confirmLabel: "Continue",
      dismissLabel: "Not Now",
    });
  });

  it("has one button on iOS, whatever the options say", () => {
    const later = { dismissLabel: "Later" };
    expect(prePrompt(TEXTS, undefined, "ios")).toEqual({
      ...TEXTS,
      permissions,
      confirmLabel: "Continue",
    });
    expect(prePrompt({ ...TEXTS, ...later }, later, "ios")?.dismissLabel).toBeUndefined();
    expect(prePrompt({ render }, later, "ios")?.dismissLabel).toBeUndefined();
  });

  it.each(["android", "web"])("has a button to close it on %s", (os) => {
    expect(prePrompt(TEXTS, undefined, os)?.dismissLabel).toBe("Not Now");
    expect(prePrompt(TEXTS, { dismissLabel: "Later" }, os)?.dismissLabel).toBe("Later");
  });

  it("opens with a render function of the hook alone", () => {
    expect(prePrompt({ render })).toMatchObject({ render });
  });

  it("stays off when the app only sets the look or the labels", () => {
    expect(prePrompt(undefined, { render, confirmLabel: "Weiter" })).toBeNull();
    expect(prePrompt(undefined, { title: "Only a title" })).toBeNull();
  });

  it("takes from the app what the hook leaves out", () => {
    expect(prePrompt(TEXTS, { render, confirmLabel: "Weiter", title: "Unused" })).toEqual({
      ...TEXTS,
      permissions,
      confirmLabel: "Weiter",
      dismissLabel: "Not Now",
      render,
    });
  });

  it("ignores options that are undefined", () => {
    expect(prePrompt({ ...TEXTS, confirmLabel: undefined }, { confirmLabel: "Weiter" })).toEqual({
      ...TEXTS,
      permissions,
      confirmLabel: "Weiter",
      dismissLabel: "Not Now",
    });
  });

  it("can get its texts from the app for every permission", () => {
    const shared = vi.fn(([name]: readonly string[]) => ({ title: `${name}!`, message: "Why" }));

    expect(prePrompt(undefined, shared)).toMatchObject({ title: "camera!", message: "Why" });
    expect(shared).toHaveBeenCalledWith(["camera"]);
  });

  it("can be turned off by the hook", () => {
    expect(prePrompt(false, TEXTS)).toBeNull();
  });
});

describe("the blocked prompt", () => {
  it("opens without any options", () => {
    expect(blockedPrompt()).toMatchObject({
      title: "Camera access is off",
      confirmLabel: "Open Settings",
    });
  });

  it("names the switches that are off, not the permission that needs them", () => {
    expect(
      blockedPrompt(undefined, undefined, ["speechRecognition"], ["microphone"]),
    ).toMatchObject({ title: "Microphone access is off" });
  });

  it("takes texts from the hook, then from the app, then the default ones", () => {
    expect(
      blockedPrompt({ title: "No camera" }, () => ({ title: "Unused", message: "Turn it on." })),
    ).toEqual({
      title: "No camera",
      message: "Turn it on.",
      permissions,
      confirmLabel: "Open Settings",
      dismissLabel: "Not Now",
    });
  });

  it("can be turned off by the hook or by the app", () => {
    expect(blockedPrompt(false)).toBeNull();
    expect(blockedPrompt(undefined, false)).toBeNull();
    expect(blockedPrompt(undefined, () => false)).toBeNull();
  });

  it("can be turned on by the hook when the app has turned it off", () => {
    expect(blockedPrompt({}, false)).toMatchObject({ title: "Camera access is off" });
  });

  it("stays away where no settings page can be opened, unless the hook asks for one", () => {
    const context = { permissions: ["camera"], steps: ["camera"], os: "web" };
    expect(resolvePrompt("blockedPrompt", undefined, { title: "Off" }, context)).toBeNull();
    expect(resolvePrompt("blockedPrompt", { message: "Click the lock." }, {}, context)).toEqual(
      expect.objectContaining({ message: "Click the lock." }),
    );
  });

  it("does not insist on tracking", () => {
    expect(blockedPrompt(undefined, undefined, ["tracking"])).toBeNull();
    expect(blockedPrompt(undefined, { confirmLabel: "Settings" }, ["tracking"])).toBeNull();
    expect(blockedPrompt({}, undefined, ["tracking"])).toMatchObject({
      title: "Tracking access is off",
    });
    expect(blockedPrompt(undefined, undefined, ["camera", "tracking"])).not.toBeNull();
  });
});
