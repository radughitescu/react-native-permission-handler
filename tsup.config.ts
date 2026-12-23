import { defineConfig } from "tsup";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/engines/expo.ts",
    "src/engines/noop.ts",
    "src/engines/rnp.ts",
    "src/engines/testing.ts",
  ],
  format: "cjs",
  dts: true,
  clean: true,
  sourcemap: true,
});
