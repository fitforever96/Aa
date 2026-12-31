import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    // A busy machine is slow, not wrong.
    testTimeout: 20_000,
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    exclude: ["tests/.scratch/**", "node_modules/**"],
    projects: [
      { extends: true, test: { name: "touch" } },
      { extends: true, test: { name: "desktop", setupFiles: ["tests/setup/desktop.ts"] } },
    ],
  },
});
