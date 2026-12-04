import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  server: {
    fs: {
      allow: [".."],
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
