import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { reactNative, render, resetHarness } from "../test/harness";
import type { AnyPermission, CustomPermission } from "./types";

vi.mock("react-native", async () => (await import("../test/harness")).reactNative);
vi.mock("./system/load-package", () => {
  const load = () => {
    throw new Error("A mock must not load permission packages");
  };
  return { loadPackage: load, loadNativePermissions: load };
});

import { Text } from "react-native";
import { checkPermission, requestPermission } from "./flow/actions";
import { configurePermissions, resetConfig } from "./flow/config";
import { type PermissionMock, mockPermissions } from "./testing";
import { PermissionGate } from "./ui/permission-gate";

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  resetHarness();
  resetConfig();
  const messages = consoleError.mock.calls.map((call) => String(call[0]).split("\n")[0] ?? "");
  expect(messages.filter((message) => !message.includes("is deprecated"))).toEqual([]);
  consoleError.mockRestore();
});

function openGate(permission: AnyPermission) {
  const root = render(
    <PermissionGate
      permission={permission}
      requestOnMount={false}
      prePrompt={{ title: "Scan codes", message: "The camera reads the code." }}
      fallback={({ status, request }) => <Text onPress={request}>{`Ask: ${status}`}</Text>}
    >
      <Text>Scanner</Text>
    </PermissionGate>,
  );
  const labels = () =>
    root.root.findAll((node) => String(node.type) === "Text").map((node) => node.children.join(""));
  return {
    labels,
    async tap(label: string) {
      const [node] = root.root.findAll(
        (each) => String(each.type) === "Text" && each.children.join("") === label,
      );
      const button = node?.props.onPress ? node : node?.parent;
      await act(async () => {
        button?.props.onPress();
      });
    },
  };
}

describe("mockPermissions", () => {
  it("knows the statuses on the first render", () => {
    mockPermissions({ camera: "granted" });
    expect(openGate("camera").labels()).toEqual(["Scanner"]);
    expect(openGate("microphone").labels()).toEqual(["Ask: denied"]);
  });

  it("allows every dialog, and lists it", async () => {
    const permissions = mockPermissions();
    const gate = openGate("camera");
    await gate.tap("Ask: denied");
    expect(permissions.dialogs).toEqual([]);
    await gate.tap("Continue");
    expect(gate.labels()).toEqual(["Scanner"]);
    expect(permissions.dialogs).toEqual(["camera"]);
  });

  it("can answer a dialog with a refusal, and then leads to Settings without a pause", async () => {
    const permissions = mockPermissions();
    permissions.setAnswer("camera", "blocked");
    const gate = openGate("camera");
    await gate.tap("Ask: denied");
    await gate.tap("Continue");
    expect(gate.labels()).toEqual(["Ask: blocked"]);

    await gate.tap("Ask: blocked");
    expect(gate.labels()[0]).toBe("Camera access is off");
    await gate.tap("Open Settings");
    expect(permissions.settingsVisits).toBe(1);

    await permissions.setStatus("camera", "granted");
    expect(gate.labels()).toEqual(["Scanner"]);
    expect(permissions.dialogs).toEqual(["camera"]);
  });

  it("asks again after an answer that leaves the dialog possible", async () => {
    const permissions = mockPermissions();
    permissions.setAnswer("camera", "denied");
    expect(await requestPermission("camera")).toBe(false);
    expect(await checkPermission("camera")).toBe("denied");
    permissions.setAnswer("camera", "granted");
    expect(await requestPermission("camera")).toBe(true);
    expect(permissions.dialogs).toEqual(["camera", "camera"]);
  });

  it("shows no dialog for a blocked or an unavailable permission", async () => {
    const permissions = mockPermissions({ camera: "blocked", motion: "unavailable" });
    expect(await requestPermission("camera")).toBe(false);
    expect(await requestPermission("motion")).toBe(false);
    expect(permissions.dialogs).toEqual([]);
  });

  it("gives a name with two steps the status that the test asks for", async () => {
    mockPermissions({ backgroundLocation: "granted", speechRecognition: "blocked" });
    expect(await checkPermission("backgroundLocation")).toBe("granted");
    expect(await checkPermission("speechRecognition")).toBe("blocked");
    expect(await checkPermission("microphone")).toBe("denied");

    const permissions = mockPermissions({ location: "granted", backgroundLocation: "denied" });
    expect(await checkPermission("backgroundLocation")).toBe("denied");
    expect(await requestPermission("backgroundLocation")).toBe(true);
    expect(permissions.dialogs).toEqual(["backgroundLocation"]);
  });

  it("replaces the functions of the app's own permissions", async () => {
    const native = vi.fn();
    const health = { name: "health", check: native, request: native };
    const permissions = mockPermissions<"health">({ health: "granted" });
    expect(await checkPermission(health)).toBe("granted");
    await permissions.setStatus("health", "denied");
    expect(await requestPermission(health)).toBe(true);
    expect(permissions.dialogs).toEqual(["health"]);
    expect(native).not.toHaveBeenCalled();
  });

  it("forgets everything that an earlier test did", async () => {
    const earlier = mockPermissions({ camera: "granted" });
    await checkPermission("camera");
    earlier.setAnswer("microphone", "blocked");
    await requestPermission("microphone");

    const permissions = mockPermissions();
    expect(openGate("camera").labels()).toEqual(["Ask: denied"]);
    expect(await requestPermission("microphone")).toBe(true);
    expect(permissions.dialogs).toEqual(["microphone"]);
  });

  it("can start anew while a prompt is open", async () => {
    const texts = { title: "Scan codes", message: "The camera reads the code." };
    const explain = vi.fn(() => {
      if (explain.mock.calls.length > 100) throw new Error("The request never ends");
      return texts;
    });
    configurePermissions({ prePrompt: explain });
    mockPermissions();
    const gate = openGate("camera");
    await gate.tap("Ask: denied");
    expect(gate.labels()).toContain("Continue");

    await act(async () => void mockPermissions({ camera: "granted" }));
    expect(gate.labels()).toEqual([]);
    expect(openGate("camera").labels()).toEqual(["Scanner"]);
  });

  it("can stay in the unknown state", async () => {
    const permissions = mockPermissions({ camera: "unknown" });
    const gate = openGate("camera");
    expect(gate.labels()).toEqual([]);
    await permissions.setStatus("camera", "granted");
    expect(gate.labels()).toEqual(["Scanner"]);
  });

  it("lists the picker for more access like a dialog", async () => {
    const permissions = mockPermissions({ photos: "limited" });
    const root = render(
      <PermissionGate permission="photos" fallback={null}>
        {(photos) => <Text onPress={photos.requestMore}>{photos.status}</Text>}
      </PermissionGate>,
    );
    const text = () => root.root.findAll((node) => String(node.type) === "Text")[0];
    await act(async () => text()?.props.onPress());
    expect(permissions.dialogs).toEqual(["photos"]);
    expect(text()?.children).toEqual(["limited"]);

    permissions.setAnswer("photos", "granted");
    await act(async () => text()?.props.onPress());
    expect(text()?.children).toEqual(["granted"]);
    expect(permissions.settingsVisits).toBe(0);
  });

  it.each(["ios", "android"])(
    "asks for photos and videos in one dialog, as %s does",
    async (os) => {
      reactNative.Platform.OS = os;
      const permissions = mockPermissions();
      permissions.setAnswer("photos", "limited");
      expect(await requestPermission(["photos", "videos"])).toBe(true);
      expect(permissions.dialogs).toEqual(["photos"]);
      expect(await checkPermission("videos")).toBe("limited");
    },
  );

  it("goes by the answer for the first name in a list of photos and videos", async () => {
    const permissions = mockPermissions();
    permissions.setAnswer("photos", "blocked");
    permissions.setAnswer("videos", "limited");
    expect(await requestPermission(["videos", "photos"])).toBe(true);
    expect(permissions.dialogs).toEqual(["videos"]);
    expect(await checkPermission(["videos", "photos"])).toBe("limited");
  });

  it.each(["ios", "android"])("opens one picker for photos and videos, as %s does", async (os) => {
    reactNative.Platform.OS = os;
    const permissions = mockPermissions({ photos: "limited", videos: "limited" });
    permissions.setAnswer("photos", "granted");
    const root = render(
      <PermissionGate permission={["photos", "videos"]} fallback={null}>
        {({ status, requestMore }) => <Text onPress={requestMore}>{status}</Text>}
      </PermissionGate>,
    );
    const text = () => root.root.findAll((node) => String(node.type) === "Text")[0];
    await act(async () => text()?.props.onPress());
    expect(permissions).toMatchObject({ dialogs: ["photos"], settingsVisits: 0 });
    expect(text()?.children).toEqual(["granted"]);
  });

  it("keeps the access to photos when a test refuses the videos", async () => {
    const permissions = mockPermissions({ photos: "granted" });
    permissions.setAnswer("videos", "blocked");
    expect(await requestPermission("videos")).toBe(false);
    expect(await checkPermission("photos")).toBe("granted");
  });

  it("goes to Settings for more access where no dialog gives it", async () => {
    const health: CustomPermission = { name: "health", check: vi.fn(), request: vi.fn() };
    const permissions = mockPermissions<"health">({ health: "limited" });
    const root = render(
      <PermissionGate permission={health} fallback={null}>
        {({ requestMore }) => <Text onPress={requestMore}>More</Text>}
      </PermissionGate>,
    );
    const [text] = root.root.findAll((node) => String(node.type) === "Text");
    await act(async () => text?.props.onPress());
    expect(permissions.settingsVisits).toBe(1);
    expect(permissions.dialogs).toEqual([]);
  });

  it.each([
    ["ios", "photos", { dialogs: ["photos"], settingsVisits: 0 }],
    ["ios", "contacts", { dialogs: ["contacts"], settingsVisits: 0 }],
    ["ios", "location", { dialogs: [], settingsVisits: 1 }],
    ["android", "photos", { dialogs: ["photos"], settingsVisits: 0 }],
    ["android", "contacts", { dialogs: [], settingsVisits: 1 }],
    ["android", "location", { dialogs: ["location"], settingsVisits: 0 }],
  ] as const)("gives more access as %s does: %s", async (os, name, expected) => {
    reactNative.Platform.OS = os;
    const permissions = mockPermissions();
    await permissions.setStatus(name, "limited");
    const root = render(
      <PermissionGate permission={name} fallback={null}>
        {({ requestMore }) => <Text onPress={requestMore}>More</Text>}
      </PermissionGate>,
    );
    const [text] = root.root.findAll((node) => String(node.type) === "Text");
    await act(async () => text?.props.onPress());
    expect(permissions).toMatchObject(expected);
  });

  it.each([true, false])(
    "updates screens without a warning (React expects act(): %s)",
    async (isExpected) => {
      const permissions = mockPermissions();
      const gate = openGate("camera");
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", isExpected);
      await permissions.setStatus("camera", "granted");
      if (!isExpected) await new Promise((resolve) => setTimeout(resolve, 20));
      vi.unstubAllGlobals();
      expect(gate.labels()).toEqual(["Scanner"]);
    },
  );

  it("knows the names of permissions in TypeScript", () => {
    expectTypeOf(mockPermissions).parameter(0).toMatchTypeOf<{ camera?: string } | undefined>();
    expectTypeOf<Parameters<PermissionMock["setStatus"]>[0]>().toEqualTypeOf<
      Parameters<PermissionMock["setAnswer"]>[0]
    >();
  });
});
