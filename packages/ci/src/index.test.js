import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkTrivyIgnore, releaseNotes, runLocal } from "./index.js";

const CHANGELOG = `# Changelog

## [next]

## [v1.2.0] - 2026-11-30

### 🚀 Features
- Export as PDF (!12)

### 📋 Deployment checklist
- Set STORAGE_KEY

## [v1.1.0] - 2026-10-01

### 🛠️ Fixes
- Login on mobile (!9)
`;

describe("releaseNotes", () => {
	it("takes the section of the tag, up to the next release", () => {
		const notes = releaseNotes(CHANGELOG, "v1.2.0");
		expect(notes).toMatch(/^### 🚀 Features\n- Export as PDF \(!12\)/);
		expect(notes).toMatch(/- Set STORAGE_KEY$/);
		expect(notes).not.toContain("Login on mobile");
	});

	it("takes the last section to the end of the file", () => {
		expect(releaseNotes(CHANGELOG, "v1.1.0")).toBe("### 🛠️ Fixes\n- Login on mobile (!9)");
	});

	it("refuses a tag without a section, and an empty section", () => {
		expect(() => releaseNotes(CHANGELOG, "v9.9.9")).toThrow(/No "## \[v9.9.9\]" heading/);
		expect(() => releaseNotes(CHANGELOG, "next")).toThrow(/is empty/);
	});

	it("does not take v1.2.0 for v1.2", () => {
		expect(() => releaseNotes(CHANGELOG, "v1.2")).toThrow(/No "## \[v1.2\]"/);
	});
});

describe("checkTrivyIgnore", () => {
	const today = new Date("2026-12-04T10:00:00Z");

	it("accepts an empty list and complete entries", () => {
		expect(checkTrivyIgnore("vulnerabilities: []\n", { today })).toEqual([]);
		const yaml = `vulnerabilities:
  - id: CVE-2026-0001
    statement: "Not reachable: the parser never sees user input (decided by the maintainer)"
    expired_at: 2027-01-31 # reviewed monthly
  - id: "GHSA-aaaa-bbbb-cccc"
    statement: Dev dependency only
    expired_at: "2026-12-04"
`;
		expect(checkTrivyIgnore(yaml, { today })).toEqual([]);
	});

	it("names what an entry lacks", () => {
		const yaml = `vulnerabilities:
  - id: CVE-2026-0002
    statement: Fine
  - id: CVE-2026-0003
    expired_at: 2027-01-01
`;
		expect(checkTrivyIgnore(yaml, { today })).toEqual(["CVE-2026-0002: needs expired_at", "CVE-2026-0003: needs a statement (why it is accepted, who decided)"]);
	});

	it("reports an expired entry and a date that is none", () => {
		const yaml = `vulnerabilities:
  - id: CVE-2026-0004
    statement: Fine
    expired_at: 2026-12-03
  - id: CVE-2026-0005
    statement: Fine
    expired_at: never
`;
		const problems = checkTrivyIgnore(yaml, { today });
		expect(problems[0]).toMatch(/CVE-2026-0004: expired on 2026-12-03/);
		expect(problems[1]).toMatch(/CVE-2026-0005: expired_at must be a date/);
	});
});

describe("runLocal", () => {
	function project(scripts) {
		const dir = mkdtempSync(join(tmpdir(), "vonall-ci-"));
		writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", private: true, scripts }));
		return dir;
	}

	it("runs the steps in order and skips scripts the project lacks", () => {
		const cwd = project({ lint: "node -e \"require('fs').appendFileSync('order','lint ')\"", check: "node -e \"require('fs').appendFileSync('order','check ')\"" });
		const lines = [];
		expect(runLocal({ cwd, steps: ["check", "test:unit", "lint"], print: (line) => lines.push(line) })).toBe(true);
		expect(readFileSync(join(cwd, "order"), "utf8")).toBe("check lint ");
		expect(lines.map((line) => line.replace(/\(\d+s\)/, "").trim())).toEqual(["✓ check", "✓ lint"]);
	});

	it("stops at the first failure and shows the end of its log", () => {
		const cwd = project({ check: "node -e \"console.error('type error in a.ts'); process.exit(2)\"", lint: "node -e \"require('fs').writeFileSync('ran','')\"" });
		const lines = [];
		expect(runLocal({ cwd, steps: ["check", "lint"], print: (line) => lines.push(line) })).toBe(false);
		expect(lines[0]).toMatch(/^✗ check/);
		expect(lines[1]).toContain("type error in a.ts");
		expect(lines[1]).toContain("full log:");
		expect(() => readFileSync(join(cwd, "ran"))).toThrow();
	});
});

describe("the command", () => {
	const cli = fileURLToPath(new URL("./cli.js", import.meta.url));
	const run = (args, cwd) => spawnSync("node", [cli, ...args], { cwd, encoding: "utf8" });

	it("prints the release notes, or fails with the reason", () => {
		const cwd = mkdtempSync(join(tmpdir(), "vonall-ci-"));
		writeFileSync(join(cwd, "CHANGELOG.md"), CHANGELOG);
		const ok = run(["release-notes", "v1.1.0"], cwd);
		expect(ok.status).toBe(0);
		expect(ok.stdout.trim()).toBe("### 🛠️ Fixes\n- Login on mobile (!9)");
		const out = run(["release-notes", "v1.2.0", "--out", "notes.md"], cwd);
		expect(out.status).toBe(0);
		expect(readFileSync(join(cwd, "notes.md"), "utf8")).toContain("Export as PDF");
		const missing = run(["release-notes", "v3.0.0"], cwd);
		expect(missing.status).toBe(1);
		expect(missing.stderr).toContain('No "## [v3.0.0]" heading');
	});

	it("fails on an accepted finding without an expiry", () => {
		const cwd = mkdtempSync(join(tmpdir(), "vonall-ci-"));
		expect(run(["trivyignore"], cwd).status).toBe(0);
		writeFileSync(join(cwd, ".trivyignore.yaml"), "vulnerabilities:\n  - id: CVE-1\n    statement: ok\n");
		const result = run(["trivyignore"], cwd);
		expect(result.status).toBe(1);
		expect(result.stdout).toContain("CVE-1: needs expired_at");
	});

	it("explains itself", () => {
		expect(run([], tmpdir()).stdout).toContain("vonall-ci <command>");
		expect(run(["nonsense"], tmpdir()).status).toBe(1);
	});
});
