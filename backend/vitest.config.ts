import { defineConfig } from "vitest/config";

export default defineConfig({
  // Two test files truncate the same sipasti_test database.
  test: {
    fileParallelism: false,
    globalSetup: ["./tests/cleanupTestDb.ts"],
  },
});
