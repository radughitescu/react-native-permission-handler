import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import { build } from "tsup";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = resolve(__dirname, "..");
const nodeModules = realpathSync(join(root, "node_modules"));
const requireFromMetro = createRequire(join(nodeModules, "metro/package.json"));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const workspace = mkdtempSync(join(realpathSync(tmpdir()), "permission-handler-"));
const dist = join(workspace, "dist");

const REACT_NATIVE = `module.exports = {
  Platform: { OS: "ios", Version: "18.0" },
  Linking: { openSettings: async () => {} },
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  StyleSheet: { create: (styles) => styles },
};`;

const WITHOUT_NATIVE_PART = `throw new Error("Cannot find the native module");`;

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

beforeAll(() => build({ dts: false, outDir: dist, silent: true }));

afterAll(() => rmSync(workspace, { recursive: true, force: true }));

function createApp(entry: string, packages: Record<string, string>): string {
  const app = mkdtempSync(join(workspace, "app-"));
  const installed: Record<string, string> = { "react-native": REACT_NATIVE, ...packages };
  for (const [name, main] of Object.entries(installed)) {
    const folder = join(app, "node_modules", name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
    writeFileSync(join(folder, "index.js"), main);
  }
  for (const name of ["react", "metro-runtime", "@babel/runtime"]) {
    cpSync(join(nodeModules, name), join(app, "node_modules", name), { recursive: true });
  }
  const library = join(app, "node_modules", manifest.name);
  for (const name of ["package.json", ...manifest.files]) {
    const source = name === "dist" ? dist : join(root, name);
    cpSync(source, join(library, name), { recursive: true });
  }
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "app", version: "1.0.0" }));
  writeFileSync(join(app, "entry.js"), entry);
  return app;
}

const checkOf = (permission: string) =>
  `global.result = require("${manifest.name}").checkPermission("${permission}");`;

const ALLOWED = `const answer = async () => ({ status: "granted", canAskAgain: true });
  exports.getPermissionsAsync = answer;
  exports.requestPermissionsAsync = answer;`;

const NATIVE_PERMISSIONS = `exports.checkMultiple = async (names) =>
  Object.fromEntries(names.map((name) => [name, "limited"]));`;

describe.each([true, false])("in a Metro bundle, with inlineRequires: %s", (inlineRequires) => {
  async function runApp(entry: string, packages: Record<string, string> = {}) {
    const app = createApp(entry, packages);
    const out = join(app, "bundle.js");
    const Metro = requireFromMetro("metro");
    const { getDefaultConfig, mergeConfig } = requireFromMetro("metro-config");
    const config = mergeConfig(await getDefaultConfig(app), {
      projectRoot: app,
      watchFolders: [app, join(nodeModules, "metro-runtime")],
      resolver: { useWatchman: false },
      transformer: {
        allowOptionalDependencies: true,
        getTransformOptions: async () => ({ transform: { inlineRequires } }),
      },
      fileMapCacheDirectory: app,
      cacheStores: [],
      reporter: { update() {} },
      maxWorkers: 1,
    });
    await Metro.runBuild(config, { entry: "entry.js", out, dev: false, platform: "ios" });

    const fatalErrors: string[] = [];
    const context: Record<string, unknown> = {
      console,
      setTimeout,
      clearTimeout,
      process: { env: { NODE_ENV: "production" } },
      ErrorUtils: { reportFatalError: (error: Error) => fatalErrors.push(error.message) },
    };
    context.global = context;
    vm.createContext(context);
    vm.runInContext(readFileSync(out, "utf8"), context);
    const result = await context.result;
    expect(fatalErrors).toEqual([]);
    return result;
  }

  it("loads without any permission package", async () => {
    const names = await runApp(`global.result = Object.keys(require("${manifest.name}"));`);
    expect(names).toEqual([
      "PermissionGate",
      "checkPermission",
      "configurePermissions",
      "requestPermission",
      "usePermission",
    ]);
  });

  it("finds the Expo module that is installed", async () => {
    expect(await runApp(checkOf("contacts"), { "expo-contacts": ALLOWED })).toBe("granted");
  });

  it("finds react-native-permissions", async () => {
    const packages = { "react-native-permissions": NATIVE_PERMISSIONS };
    expect(await runApp(checkOf("contacts"), packages)).toBe("limited");
  });

  it("reports a permission without an installed module as unavailable", async () => {
    expect(await runApp(checkOf("contacts"))).toBe("unavailable");
  });

  it("skips modules without their native part", async () => {
    const packages = {
      "expo-calendar": WITHOUT_NATIVE_PART,
      "react-native-permissions": WITHOUT_NATIVE_PART,
    };
    expect(await runApp(checkOf("calendar"), packages)).toBe("unavailable");
    const next = { ...packages, "react-native-permissions": NATIVE_PERMISSIONS };
    expect(await runApp(checkOf("calendar"), next)).toBe("limited");
  });

  it("shares its state with the entry point for tests", async () => {
    const entry = `require("${manifest.name}/testing").mockPermissions({ camera: "granted" });
      ${checkOf("camera")}`;
    expect(await runApp(entry)).toBe("granted");
  });
});
