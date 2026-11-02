import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

// esbuild (vitest's default transform) handles .tsx automatic-JSX-runtime
// transformation natively — no @vitejs/plugin-react needed, which also
// avoids a real peer-dependency conflict found during this session
// (plugin-react@6.x requires vite@^8, vitest@2.x bundles vite@^5).
export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "src"),
      // See tests/mocks/server-only.ts for why this exists.
      "server-only": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "tests/mocks/server-only.ts"),
    },
  },
  esbuild: {
    jsx: "automatic",
  },
});
