import { defineConfig } from "vitest/config";

// The tests with real containers run apart (vitest.docker.config.js)
export default defineConfig({ test: { include: ["src/**/*.test.js"], exclude: ["src/**/*.docker.test.js"] } });
