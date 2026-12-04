import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

// The hooks are rune modules (.svelte.ts) whose effects must run. In a DOM environment the plugin compiles them for
// the client and "svelte" is its browser build; in Node both would be the server's, where effects never run
export default defineConfig({
	plugins: [svelte()],
	resolve: { conditions: ["browser"] },
	test: { include: ["src/**/*.test.ts"], environment: "happy-dom" },
});
