// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vitest runs in the package folder
const root = process.cwd();

describe("the built registry (r/)", () => {
	it("is what registry.json and the sources build: run `pnpm registry:build` and commit after a change", () => {
		const out = mkdtempSync(join(tmpdir(), "vonall-ui-"));
		const built = spawnSync("pnpm", ["exec", "shadcn-svelte", "registry", "build", "--output", out], { cwd: root, encoding: "utf8" });
		expect(built.status, built.stdout + built.stderr).toBe(0);
		const names = readdirSync(out).sort();
		expect(readdirSync(join(root, "r")).sort()).toEqual(names);
		for (const name of names) expect(readFileSync(join(root, "r", name), "utf8"), name).toBe(readFileSync(join(out, name), "utf8"));
	}, 60_000);

	it("points every import at an alias the installing project has", () => {
		for (const name of readdirSync(join(root, "r")).filter((n) => n !== "index.json")) {
			const item = JSON.parse(readFileSync(join(root, "r", name), "utf8"));
			for (const file of item.files) expect(file.content, name).not.toContain("$lib/");
		}
	});
});
