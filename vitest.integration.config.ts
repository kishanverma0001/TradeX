import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    setupFiles: ["tests/integration/trace.ts"],
    fileParallelism: false,
    testTimeout: 30000,
  },
});
