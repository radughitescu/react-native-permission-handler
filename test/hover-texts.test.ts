import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "tsup";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = resolve(__dirname, "..");
const script = join(root, "scripts/add-hover-texts.mjs");
const workspace = mkdtempSync(join(realpathSync(tmpdir()), "hover-texts-"));

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function addTexts(types: string, page: string): string {
  const folder = mkdtempSync(join(workspace, "small-"));
  mkdirSync(join(folder, "docs/api"), { recursive: true });
  writeFileSync(join(folder, "docs/api/lamp.md"), page);
  writeFileSync(join(folder, "index.d.ts"), types);
  try {
    execFileSync("node", [script, folder, join(folder, "docs")], { stdio: "pipe" });
  } catch (error) {
    throw new Error(String(Reflect.get(Object(error), "stderr")));
  }
  return readFileSync(join(folder, "index.d.ts"), "utf8");
}

const PAGE = `# \`useLamp\`

Returns a lamp that is
[easy](../guide/start.md#easy) to use.

## What it returns: \`Lamp\`

| Member | Type | Description |
|--------|------|-------------|
| \`isOn\`, \`isOff\` | \`boolean\` | The state of the [lamp](#colors). |
| \`toggle\` | \`"on" \\| "off"\` | Turns it \`on\` or \`off\`. |

### \`Color\`

| Color | Meaning |
|-------|---------|
| \`red\` | Stop. |
| \`green\` | Go. |
`;

const TYPES = `type Color = "red" | "green";
interface Lamp {
    isOn: boolean;
    isOff: boolean;
    toggle: () => void;
}
declare function useLamp(): Lamp;
export { type Color, type Lamp, useLamp };
`;

describe("the script that adds hover texts", () => {
  it("copies the descriptions of the API pages to the types", () => {
    const site = "https://radughitescu.github.io/react-native-permission-handler";
    expect(addTexts(TYPES, PAGE)).toBe(`/**
 * - \`red\`: Stop.
 * - \`green\`: Go.
 *
 * [Documentation](${site}/api/lamp#color)
 */
type Color = "red" | "green";
interface Lamp {
    /** The state of the [lamp](${site}/api/lamp#colors). */
    isOn: boolean;
    /** The state of the [lamp](${site}/api/lamp#colors). */
    isOff: boolean;
    /** Turns it \`on\` or \`off\`. */
    toggle: () => void;
}
/**
 * Returns a lamp that is [easy](${site}/guide/start#easy) to use.
 *
 * [Documentation](${site}/api/lamp)
 */
declare function useLamp(): Lamp;
export { type Color, type Lamp, useLamp };
`);
  });

  it("fails when a member is missing on the pages", () => {
    const types = TYPES.replace("isOff: boolean;", "isOff: boolean; watts: number;");
    expect(() => addTexts(types, PAGE)).toThrow(/Lamp\.watts has no description/);
  });

  it("fails when the pages describe something that does not exist", () => {
    expect(() => addTexts(TYPES, PAGE.replace("`toggle`", "`flip`"))).toThrow(
      /Lamp\.flip does not exist/,
    );
    expect(() => addTexts(TYPES, PAGE.replace("`green`", "`blue`"))).toThrow(
      /Color\.blue does not exist/,
    );
  });

  it("fails when an exported function has no page", () => {
    const types = `${TYPES}declare function dim(): void;\nexport { dim };\n`;
    expect(() => addTexts(types, PAGE)).toThrow(/dim has no description/);
  });
});

describe("the published types", () => {
  const dist = join(workspace, "dist");
  const file = join(root, "samples/hover.tsx");
  const code = `
    import {
      PermissionGate, checkPermission, configurePermissions, requestPermission, usePermission,
    } from "react-native-permission-handler";
    import { mockPermissions } from "react-native-permission-handler/testing";
    const camera = usePermission("camera", {
      prePrompt: { title: "Calls", message: "Others can see you.", confirmLabel: "Next" },
      blockedPrompt: { dismissLabel: "Later" },
    });
    const photos = usePermission("photos", {
      prePrompt: { title: "Album", message: "Pick some.", render: ({ confirm }) => null },
    });
    camera.request();
    requestPermission("camera");
    checkPermission("camera");
    configurePermissions({ accentColor: "red", onEvent: ({ status }) => status });
    mockPermissions().setAnswer("camera", "blocked");
    const gate = <PermissionGate permission="camera" fallback={null}>{null}</PermissionGate>;
  `;
  let service: ts.LanguageService;

  beforeAll(async () => {
    await build({ outDir: dist, silent: true });
    execFileSync("node", [script, dist]);
    const { config } = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile);
    const options: ts.CompilerOptions = {
      ...ts.parseJsonConfigFileContent(config, ts.sys, root).options,
      paths: {
        "react-native-permission-handler": [join(dist, "index.d.ts")],
        "react-native-permission-handler/testing": [join(dist, "testing.d.ts")],
      },
    };
    const read = (path: string) => (path === file ? code : ts.sys.readFile(path));
    service = ts.createLanguageService({
      ...ts.sys,
      useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,
      fileExists: (path) => path === file || ts.sys.fileExists(path),
      readFile: read,
      getCompilationSettings: () => options,
      getCurrentDirectory: () => root,
      getDefaultLibFileName: ts.getDefaultLibFilePath,
      getScriptFileNames: () => [file],
      getScriptVersion: () => "1",
      getScriptSnapshot: (path) => {
        const text = read(path);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
    });
  });

  it.each([
    [`usePermission("`, /Returns the status of a permission/],
    ["prePrompt: {", /explanation that .request\(\). shows/],
    ["title: ", /heading of the prompt/],
    ["message: ", /sentences below the heading/],
    ["confirmLabel: ", /"Continue" on the pre-prompt/],
    ["dismissLabel: ", /button that closes the prompt/],
    ["render: ", /prompt of your own/],
    ["confirm }", /Goes on to the system dialog/],
    ["request();", /Resolves with .true. when there is access/],
    [`requestPermission("`, /Opens the system dialog/],
    [`checkPermission("`, /Reads the status/],
    ["configurePermissions({", /defaults for the whole app/],
    ["accentColor: ", /color of the main button/],
    ["onEvent: ", /each step that a user takes/],
    ["mockPermissions()", /Replaces the system dialogs/],
    ["setAnswer(", /how the user answers/],
    ["PermissionGate permission", /Shows its children only with access/],
    ["fallback=", /What to show without access/],
  ])("explain %s in the editor", (target, text) => {
    const info = service.getQuickInfoAtPosition(file, code.indexOf(target) + 1);
    expect(ts.displayPartsToString(info?.documentation)).toMatch(text);
  });
});
