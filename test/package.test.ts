import { existsSync, readFileSync, readdirSync } from "node:fs";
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
    const names = readdirSync("src/engines/optional").map((file) => file.replace(".ts", ""));
    for (const name of names) {
      const source = readFileSync(`src/engines/optional/${name}.ts`, "utf8");
      expect(source).toContain(`require("${name}")`);
    }

    expect(names.length).toBeGreaterThan(10);
    expect(Object.keys(manifest.peerDependencies)).toEqual(expect.arrayContaining(names));
  });
});
