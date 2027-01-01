import { defineConfig } from "vitest/config";

// Model and transport tests exercise real Vue reactivity, not the host runtime rewrite.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });
