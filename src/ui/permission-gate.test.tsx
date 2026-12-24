import { StrictMode, createElement, useState } from "react";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasActivity, mountInActivity, resetHarness, spyOnConsole } from "../../test/harness";
import { Phone, pass, settle } from "../../test/phone";

vi.mock("react-native", async () => (await import("../../test/harness")).reactNative);
vi.mock("../system/load-package", async () => (await import("../../test/phone")).packageLoader);

import { Text } from "react-native";
import { openScreen } from "../../test/screen";
import { forgetEverything } from "../flow/reset";
import { PermissionGate } from "./permission-gate";

const prePrompt = { title: "Scan codes", message: "The camera reads the code." };

let output: ReturnType<typeof spyOnConsole>;
let phone: Phone;

beforeEach(() => {
  vi.useFakeTimers();
  output = spyOnConsole();
  phone = new Phone("ios", "react-native-permissions");
});

afterEach(async () => {
  resetHarness();
  await vi.advanceTimersByTimeAsync(0);
  forgetEverything();
  output.restore();
  vi.useRealTimers();
});

const fallback = <Text>No camera</Text>;
const scanner = <Text>Scanner</Text>;

describe("PermissionGate", () => {
  it("shows the children at once when access is there", async () => {
    phone.set("camera", "granted");
    const screen = openScreen(
      <PermissionGate permission="camera" prePrompt={prePrompt} fallback={fallback}>
        {scanner}
      </PermissionGate>,
    );
    expect(screen.texts()).toEqual([]);
    await settle();
    expect(screen.texts()).toEqual(["Scanner"]);
    expect(phone.dialogs).toEqual([]);
  });

  it("asks when it is mounted, with the fallback behind the prompt", async () => {
    const screen = openScreen(
      <PermissionGate permission="camera" prePrompt={prePrompt} fallback={fallback}>
        {scanner}
      </PermissionGate>,
    );
    await settle();
    expect(screen.texts()).toEqual([
      "Scan codes",
      "The camera reads the code.",
      "Continue",
      "No camera",
    ]);
    await screen.tap("Continue");
    await phone.allow();
    expect(screen.texts()).toEqual(["Scanner"]);
  });

  it("shows the fallback after a refusal, and does not ask again by itself", async () => {
    const screen = openScreen(
      <PermissionGate permission="camera" fallback={fallback}>
        {scanner}
      </PermissionGate>,
    );
    await settle();
    await phone.refuse();
    await phone.leaveAndReturn();
    await pass(10_000);
    expect(screen.texts()).toEqual(["No camera"]);
    expect(phone.dialogs).toEqual(["camera"]);
  });

  it("lets the fallback ask again", async () => {
    const screen = openScreen(
      <PermissionGate
        permission="camera"
        fallback={({ status, request }) => <Text onPress={request}>{`Camera: ${status}`}</Text>}
      >
        {scanner}
      </PermissionGate>,
    );
    await settle();
    await phone.refuse();
    await screen.tap("Camera: blocked");
    expect(screen.texts()).toContain("Camera access is off");
    await screen.tap("Open Settings");
    await phone.returnFromSettings(() => phone.set("camera", "granted"));
    expect(screen.texts()).toEqual(["Scanner"]);
  });

  it("can leave the first request to the fallback", async () => {
    const screen = openScreen(
      <PermissionGate
        permission="camera"
        requestOnMount={false}
        fallback={(camera) => <Text onPress={camera.request}>Turn on</Text>}
      >
        {scanner}
      </PermissionGate>,
    );
    await settle();
    expect(phone.dialogs).toEqual([]);
    await screen.tap("Turn on");
    await phone.allow();
    expect(screen.texts()).toEqual(["Scanner"]);
  });

  it("asks once, no matter how often requestOnMount is turned on", async () => {
    phone = new Phone("android", "react-native-permissions");
    const gate = (requestOnMount: boolean) => (
      <PermissionGate permission="camera" requestOnMount={requestOnMount} fallback={null}>
        {scanner}
      </PermissionGate>
    );
    const screen = openScreen(gate(false));
    await settle();
    screen.rerender(gate(true));
    await settle();
    await phone.refuse();
    screen.rerender(gate(false));
    screen.rerender(gate(true));
    await pass(1_000);
    expect(phone.dialogs).toEqual(["camera"]);
  });

  it("gives the permission to its children, too", async () => {
    phone.set("photos", "limited");
    const screen = openScreen(
      <PermissionGate permission="photos" fallback={null}>
        {({ status, requestMore }) => <Text onPress={requestMore}>{`Photos: ${status}`}</Text>}
      </PermissionGate>,
    );
    await settle();
    await screen.tap("Photos: limited");
    expect(phone.pickers).toEqual(["photos"]);
  });

  it("goes back to the fallback when access is gone", async () => {
    phone.set("location", "granted");
    const screen = openScreen(
      <PermissionGate permission="location" fallback={fallback}>
        {scanner}
      </PermissionGate>,
    );
    await settle();
    await phone.leaveAndReturn(() => phone.set("location", "refused"));
    expect(screen.texts()).toEqual(["No camera"]);
    expect(phone.requests).toEqual([]);
  });

  it("asks once in StrictMode", async () => {
    openScreen(
      <StrictMode>
        <PermissionGate permission="camera" fallback={fallback}>
          {scanner}
        </PermissionGate>
      </StrictMode>,
    );
    await settle();
    await phone.refuse();
    await pass(10_000);
    expect(phone.dialogs).toEqual(["camera"]);
  });

  it.skipIf(!hasActivity)("does not ask again when it is hidden and shown", async () => {
    const activity = mountInActivity(
      <PermissionGate permission="camera" fallback={fallback}>
        {scanner}
      </PermissionGate>,
    );
    await settle();
    await phone.refuse();
    activity.hide();
    await settle();
    activity.show();
    await pass(10_000);
    expect(phone.requests).toEqual(["camera"]);
  });

  it("asks for another permission when it changes", async () => {
    let setPermission: (name: "camera" | "microphone") => void = () => {};
    function Screen() {
      const [permission, set] = useState<"camera" | "microphone">("camera");
      setPermission = set;
      return (
        <PermissionGate permission={permission} fallback={fallback}>
          {scanner}
        </PermissionGate>
      );
    }
    openScreen(createElement(Screen));
    await settle();
    await phone.allow();
    await act(async () => setPermission("microphone"));
    await settle();
    expect(phone.dialogs).toEqual(["camera", "microphone"]);
  });

  it("does not bring back a refused dialog when another gate takes its place", async () => {
    phone = new Phone("android", "react-native-permissions");
    const gate = (key: string) => (
      <PermissionGate key={key} permission="camera" fallback={fallback}>
        {scanner}
      </PermissionGate>
    );
    const screen = openScreen(gate("first"));
    await settle();
    screen.rerender(gate("second"));
    await phone.refuse();
    await pass(5_000);
    expect(phone.dialogs).toEqual(["camera"]);
    expect(screen.texts()).toEqual(["No camera"]);
  });

  it("names a missing fallback once it is needed", async () => {
    const props = { permission: "camera", children: scanner } as const;
    const gate = Reflect.apply(createElement, null, [PermissionGate, props]);
    const screen = openScreen(gate);
    await settle();
    expect(output.errors()).toHaveLength(1);
    expect(output.errors()[0]).toMatch(/"camera".*fallback.*#gate-without-fallback/s);
    await phone.refuse();
    expect(screen.texts()).toEqual([]);
  });

  it("does not miss a fallback that is not needed", async () => {
    phone.set("camera", "granted");
    const props = { permission: "camera", children: scanner } as const;
    openScreen(Reflect.apply(createElement, null, [PermissionGate, props]));
    await settle();
    expect(output.all()).toEqual([]);
  });

  it("accepts null as a fallback", async () => {
    openScreen(
      <PermissionGate permission="camera" fallback={null}>
        {scanner}
      </PermissionGate>,
    );
    await settle();
    await phone.refuse();
    expect(output.all()).toEqual([]);
  });
});
