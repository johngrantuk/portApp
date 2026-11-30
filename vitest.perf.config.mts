// LO4 4.3: sampling config for QR-2 timing (not part of `npm test`). Run: npm run perf
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": src("./src"), "server-only": src("./tests/stubs/server-only.ts") } },
  test: { environment: "node", include: ["tests/perf/**/*.perf.ts"] },
});
