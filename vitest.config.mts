import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Set VITEST_SCRIPTS=1 to run the one-off scripts in scripts/ instead of the tests.
  test: { include: process.env.VITEST_SCRIPTS ? ["scripts/**/*.test.ts"] : ["tests/**/*.test.ts"] },
});
