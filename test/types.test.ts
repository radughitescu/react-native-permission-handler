import { describe, expect, it } from "vitest";
import { compile } from "./compile";

const IMPORTS = `
  import type { ReactElement } from "react";
  import { Button } from "react-native";
  import {
    type CustomPermission, type ExpoPermission, PermissionGate, type PermissionStatus,
    type PromptProps, checkPermission, configurePermissions, requestPermission, usePermission,
  } from "react-native-permission-handler";
  import { mockPermissions } from "react-native-permission-handler/testing";
`;

const GOOD = `
  const camera = usePermission("camera");
  const isGranted: boolean = await camera.request();
  const both = usePermission(["camera", "microphone"], {
    prePrompt: { title: "Calls", message: "Others can see and hear you." },
  });
  const status = both.statuses.microphone;
  if (status === "blocked") await both.openSettings();

  const health: CustomPermission<"health"> = {
    name: "health",
    check: async () => "denied",
    request: async () => "granted",
  };
  const brightness: ExpoPermission<"brightness"> = {
    name: "brightness",
    expoModule: {
      getPermissionsAsync: async () => ({ status: "granted", canAskAgain: true }),
      requestPermissionsAsync: async () => ({ status: "granted", canAskAgain: true }),
    },
  };
  const mixed = usePermission(["location", health, brightness], {
    prePrompt: { render: ({ title, confirm }) => <Button title={title} onPress={confirm} /> },
  });
  const known: PermissionStatus = mixed.statuses.health ?? mixed.statuses.brightness;

  const names = ["camera", "microphone"] as const;
  usePermission(names).statuses.camera;
  requestPermission(isGranted ? "photos" : "contacts");
  configurePermissions({
    accentColor: "#0057b8",
    blockedPrompt: (permissions) => ({ title: permissions.join(" and ") }),
  });
  const Sheet = ({ confirmLabel, dismissLabel, confirm, dismiss }: PromptProps) => (
    <>
      <Button title={confirmLabel} onPress={confirm} />
      {dismissLabel && <Button title={dismissLabel} onPress={dismiss} />}
    </>
  );
  configurePermissions({ prePrompt: { render: Sheet }, blockedPrompt: { render: Sheet } });
  mockPermissions({ camera: "granted" }).setAnswer("photos", "blocked");
  mockPermissions<"health">({ health: "denied" }).setStatus("health", "granted");
  export const gate = <PermissionGate permission="camera" fallback={null}>{null}</PermissionGate>;
`;

const TYPESCRIPT_5_0 = `
  const gate: ReactElement = PermissionGate({ permission: "camera", fallback: null, children: 1 });
  export const Prompt = (): ReactElement => usePermission("camera").prompt;
`;

const BAD: ReadonlyArray<[code: string, message: RegExp]> = [
  [`usePermission("camra");`, /"camra"/],
  [`usePermission(["camera", "mic"]);`, /"mic"/],
  [`usePermission("camera").statuses.microphone;`, /microphone/],
  [`usePermission("camera", { prePromt: {} });`, /prePromt/],
  [`usePermission("camera", { prePrompt: { title: "Calls" } });`, /'message' is missing/],
  [`usePermission("camera", { prePrompt: { title: 1, message: "" } });`, /'number'.*'string'/],
  [`usePermission("camera", { prePrompt: { title: "", message: "", render: 5 } });`, /'number'/],
  [`usePermission("camera", { prePrompt: { title: "", message: "", text: "" } });`, /'text'/],
  [`usePermission("camera", { prePrompt: true });`, /true/],
  [
    "export const Sheet = ({ dismissLabel }: PromptProps) => <Button title={dismissLabel} />;",
    /'undefined'.*'string'/,
  ],
  [`const isGranted: boolean = checkPermission("camera");`, /Promise/],
  [`requestPermission("camera") === "granted";`, /no overlap/],
  [`usePermission("camera").status === "allowed";`, /"allowed"/],
  [`const own: CustomPermission = { name: "own", check: async () => "denied" };`, /request/],
  [`declare const own: CustomPermission<"own">; usePermission(own).statuses.owm;`, /'owm'/],
  [`<PermissionGate permission="camera">{null}</PermissionGate>;`, /fallback/],
  [`mockPermissions({ camra: "granted" });`, /camra/],
  [`mockPermissions({ camera: "allowed" });`, /"allowed"/],
  [`mockPermissions().setAnswer("camra", "granted");`, /"camra"/],
];

describe("the types", () => {
  const sources = new Map([
    ["good.tsx", IMPORTS + GOOD],
    ["typescript-5-0.tsx", IMPORTS + TYPESCRIPT_5_0],
    ...BAD.map(([code], index): [string, string] => [`bad-${index}.tsx`, IMPORTS + code]),
  ]);
  const problems = compile(sources);

  it("accept every way to use the library", () => {
    expect(problems.get("good.tsx")).toEqual([]);
  });

  it("make components that TypeScript 5.0 accepts, which wants elements", () => {
    expect(problems.get("typescript-5-0.tsx")).toEqual([]);
  });

  it.each(BAD.map(([code, message], index) => ({ code, message, index })))(
    "name the mistake in $code",
    ({ message, index }) => {
      const found = problems.get(`bad-${index}.tsx`) ?? [];
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(message);
    },
  );
});
