import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/main.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // The engine is TypeScript source in the workspace: bundle it into the server build.
  noExternal: ["@duoverse/engine"],
});
