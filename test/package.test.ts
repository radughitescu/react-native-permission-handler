import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const manifest = readJson("package.json");
const subPaths = Object.keys(manifest.exports)
  .filter((key) => key.startsWith("./") && key !== "./package.json")
  .map((key) => key.slice(2));

describe("the published package", () => {
  it("has an engine entry point per adapter", () => {
    expect(subPaths.sort()).toEqual(["expo", "noop", "rnp", "testing"]);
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

  it("declares every module that it looks for", () => {
    const source = ["src/engines/expo-modules.ts", "src/engines/rnp-module.ts"]
      .map((path) => readFileSync(path, "utf8"))
      .join("\n");
    const loaded = [...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1]);

    expect(loaded.length).toBeGreaterThan(10);
    expect(Object.keys(manifest.peerDependencies)).toEqual(expect.arrayContaining(loaded));
  });
});
