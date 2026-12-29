import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  // A busy machine is slow, not wrong.
  test: { environment: "node", testTimeout: 20_000, include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"] },
});
