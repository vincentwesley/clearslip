import { defineConfig } from "vitest/config";

export default defineConfig({ define: { __ASK__: "true", __STRONG__: "false" }, test: { include: ["tests/**/*.test.ts"], exclude: ["tests/e2e/**", "node_modules/**"] } });

