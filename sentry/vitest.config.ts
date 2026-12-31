import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { defaultExclude, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    maxWorkers: 2,
    testTimeout: 30000,
    minWorkers: 1,
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    // node --test runs this suite against the built package.
    exclude: [...defaultExclude, "test/node-package.test.ts"],
    setupFiles: ["./test/setup.ts"],
    restoreMocks: true,
    clearMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts"],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 70,
        statements: 70,
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(dirname(fileURLToPath(new URL(import.meta.url))), "src"),
    },
  },
});
