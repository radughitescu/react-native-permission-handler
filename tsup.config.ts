import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/**/*.{ts,tsx}", "!src/**/*.test.{ts,tsx}", "!src/types.ts"],
  bundle: false,
  format: "cjs",
  dts: { entry: { index: "src/index.ts", testing: "src/testing.ts" } },
  clean: true,
  sourcemap: true,
});
