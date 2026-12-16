import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "server/**/*.test.ts",
      "client/**/*.test.ts",
      "shared/**/*.test.ts",
      "eval/**/*.test.ts",
    ],
  },
});
