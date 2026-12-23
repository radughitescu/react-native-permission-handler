import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/**/*.{ts,tsx}", "!src/**/*.test.{ts,tsx}", "!src/types.ts"],
  bundle: false,
  format: "cjs",
  dts: {
    entry: {
      index: "src/index.ts",
      "engines/expo": "src/engines/expo.ts",
      "engines/noop": "src/engines/noop.ts",
      "engines/rnp": "src/engines/rnp.ts",
      "engines/testing": "src/engines/testing.ts",
    },
  },
  clean: true,
  sourcemap: true,
});
