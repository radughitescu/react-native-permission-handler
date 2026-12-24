import { existsSync, readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => (await import("./harness")).reactNative);

import { EXPO_SOURCES } from "../src/system/expo";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const manifest = readJson("package.json");
const subPaths = Object.keys(manifest.exports)
  .filter((key) => key.startsWith("./") && key !== "./package.json")
  .map((key) => key.slice(2));

describe("the published package", () => {
  it("has one more entry point, for tests", () => {
    expect(subPaths).toEqual(["testing"]);
  });

  it.each(subPaths)("resolves /%s without support for package exports", (name) => {
    expect(manifest.files).toContain(name);
    expect(existsSync(`${name}/package.json`)).toBe(true);
    const proxy = readJson(`${name}/package.json`);

    const target = manifest.exports[`./${name}`];
    expect(`./${posix.join(name, proxy.main)}`).toBe(target.default);
    expect(`./${posix.join(name, proxy.types)}`).toBe(target.types);
  });

  it("asks for no permission library", () => {
    expect(manifest.dependencies).toBeUndefined();
    const required = Object.keys(manifest.peerDependencies).filter(
      (name) => !manifest.peerDependenciesMeta[name]?.optional,
    );
    expect(required).toEqual(["react", "react-native"]);
  });

  it("declares every module that it looks for, and no other", () => {
    const names = readdirSync("src/system/optional").map((file) => file.replace(".ts", ""));
    for (const name of names) {
      const source = readFileSync(`src/system/optional/${name}.ts`, "utf8");
      expect(source.match(/require\("([^"]+)"\)/g)).toEqual([`require("${name}")`]);
    }
    expect(names.length).toBeGreaterThan(10);
    expect(Object.keys(manifest.peerDependenciesMeta).sort()).toEqual(names.sort());
  });
});

describe("the app that is built against the real Expo modules", () => {
  const app = readFileSync("fixtures/expo-only/expo-functions.ts", "utf8");
  const aliases = new Map(
    [...app.matchAll(/import \* as (\w+) from "([^"]+)"/g)].map(([, alias, name]) => [name, alias]),
  );

  const sources = [...EXPO_SOURCES.values()].flat().filter(({ from }) => from !== "expo-av");

  it("uses every function that the library looks for", () => {
    expect(sources.length).toBeGreaterThan(15);
    for (const { from, check, request } of sources) {
      for (const [name] of [check, request]) {
        expect(app, `${from} ${name}`).toContain(`${aliases.get(from)}.${name},`);
      }
    }
  });

  it("installs every package", () => {
    const script = readFileSync("scripts/test-expo-app.sh", "utf8");
    for (const { from } of sources) expect(script).toContain(from);
  });
});
