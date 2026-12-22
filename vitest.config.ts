import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.ts"],
    // booting the whole app in jsdom can take a while on a busy machine
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
