import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cutRelease, foldFragments, nextVersion, releaseNotes, withVersion } from "./index.js";

const CHANGELOG = `# Changelog

What changed, newest first.

## [next]
### 🛠️ Fixes
- The date picker opens on a phone (!7)

## [v0.3.2] - 2026-01-10
### 🚀 Features
- Export as PDF (!5)
`;

describe("foldFragments", () => {
	it("sorts the entries under their sections, in the order of a changelog", () => {
		const folded = foldFragments(CHANGELOG, [
			{ name: "pdf.md", text: "### ⚙️ Chores\n- Node 24\n\n### 🚀 Features\n- Share a link\n  with a second line\n" },
			{ name: "fix.md", text: "### 🛠️ Fixes\n- No empty mail\n\n### 📋 Deployment checklist\n- [ ] Set `SMTP_HOST`\n" },
		]);
		expect(folded).toBe(`# Changelog

What changed, newest first.

## [next]
### 🚀 Features
- Share a link
  with a second line

### 🛠️ Fixes
- The date picker opens on a phone (!7)
- No empty mail

### ⚙️ Chores
- Node 24

### 📋 Deployment checklist
- [ ] Set \`SMTP_HOST\`

## [v0.3.2] - 2026-01-10
### 🚀 Features
- Export as PDF (!5)
`);
	});

	it("keeps a section of its own after the known ones, and changes nothing without fragments", () => {
		expect(foldFragments(CHANGELOG, [])).toBe(CHANGELOG);
		const folded = foldFragments(CHANGELOG, [{ name: "a.md", text: "### 🔒 Security\n- Sessions end after a day\n" }]);
		expect(folded.indexOf("### 🔒 Security")).toBeGreaterThan(folded.indexOf("### 🛠️ Fixes"));
		expect(folded.indexOf("### 🔒 Security")).toBeLessThan(folded.indexOf("## [v0.3.2]"));
	});

	it("adds the heading to a changelog without one, before the first release", () => {
		const folded = foldFragments("# Changelog\n\n## [v0.1.0] - 2026-01-01\n### 🚀 Features\n- First\n", [{ name: "a.md", text: "### 🛠️ Fixes\n- A fix\n" }]);
		expect(folded).toBe("# Changelog\n\n## [next]\n### 🛠️ Fixes\n- A fix\n\n## [v0.1.0] - 2026-01-01\n### 🚀 Features\n- First\n");
		expect(foldFragments("# Changelog\n", [{ name: "a.md", text: "### 🛠️ Fixes\n- A fix\n" }])).toBe("# Changelog\n\n## [next]\n### 🛠️ Fixes\n- A fix\n");
	});

	it("refuses a fragment whose entries have no section", () => {
		expect(() => foldFragments(CHANGELOG, [{ name: "loose.md", text: "- An entry nobody can place\n" }])).toThrow('loose.md: its entries need a section');
	});
});

describe("cutRelease", () => {
	it("names the section after the version and leaves an empty next above it", () => {
		const { changelog, notes } = cutRelease(CHANGELOG, "v0.3.3", "2026-02-01");
		expect(changelog).toBe(`# Changelog

What changed, newest first.

## [next]

## [v0.3.3] - 2026-02-01
### 🛠️ Fixes
- The date picker opens on a phone (!7)

## [v0.3.2] - 2026-01-10
### 🚀 Features
- Export as PDF (!5)
`);
		expect(notes).toBe("### 🛠️ Fixes\n- The date picker opens on a phone (!7)");
		expect(releaseNotes(changelog, "v0.3.3")).toBe(notes);
	});

	it("leaves empty sections out", () => {
		const { notes } = cutRelease("# Changelog\n\n## [next]\n### 🚀 Features\n\n### 🛠️ Fixes\n- A fix\n", "v1.0.0", "2026-02-01");
		expect(notes).toBe("### 🛠️ Fixes\n- A fix");
	});

	it("refuses an empty release, a version that exists and what is no version or date", () => {
		expect(() => cutRelease("# Changelog\n\n## [next]\n\n## [v0.1.0] - 2026-01-01\n- x\n", "v0.1.1", "2026-02-01")).toThrow("Nothing to release");
		expect(() => cutRelease(CHANGELOG, "v0.3.2", "2026-02-01")).toThrow('already has a section "## [v0.3.2]"');
		expect(() => cutRelease(CHANGELOG, "0.3.3", "2026-02-01")).toThrow("A version looks like");
		expect(() => cutRelease(CHANGELOG, "v0.3.3", "1.2.2026")).toThrow("A date looks like");
	});
});

describe("nextVersion", () => {
	const withFeature = foldFragments(CHANGELOG, [{ name: "a.md", text: "### 🚀 Features\n- New\n" }]);

	it("is the next patch, or the next minor for a feature when asked so", () => {
		expect(nextVersion("v0.3.2", CHANGELOG)).toBe("v0.3.3");
		expect(nextVersion("v0.3.2", withFeature)).toBe("v0.3.3");
		expect(nextVersion("v0.3.2", withFeature, { features: "minor" })).toBe("v0.4.0");
		expect(nextVersion("v0.3.2", CHANGELOG, { features: "minor" })).toBe("v0.3.3");
		expect(nextVersion("0.9.9\n", CHANGELOG)).toBe("v0.9.10");
	});

	it("is the first version without a release, and refuses a tag that is none", () => {
		expect(nextVersion(null, CHANGELOG)).toBe("v0.1.0");
		expect(nextVersion("", CHANGELOG, { first: "v0.0.1" })).toBe("v0.0.1");
		expect(() => nextVersion("nightly", CHANGELOG)).toThrow("is no version");
	});
});

describe("the changelog commands", () => {
	const cli = fileURLToPath(new URL("./cli.js", import.meta.url));
	/**
	 * @param {string} cwd
	 * @param {...string} args
	 */
	const run = (cwd, ...args) => spawnSync(process.execPath, [cli, "changelog", ...args], { cwd, encoding: "utf8" });

	it("folds the fragments in and removes them, the README stays", () => {
		const dir = mkdtempSync(join(tmpdir(), "vonall-ci-changelog-"));
		writeFileSync(join(dir, "CHANGELOG.md"), CHANGELOG);
		mkdirSync(join(dir, "changelog"));
		writeFileSync(join(dir, "changelog/README.md"), "# Changelog fragments\n");
		writeFileSync(join(dir, "changelog/share.md"), "### 🚀 Features\n- Share a link\n");
		const result = run(dir, "fold");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("changelog/share.md");
		expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toContain("### 🚀 Features\n- Share a link\n\n### 🛠️ Fixes");
		expect(existsSync(join(dir, "changelog/share.md"))).toBe(false);
		expect(existsSync(join(dir, "changelog/README.md"))).toBe(true);
		expect(run(dir, "fold").stdout).toContain("No fragments");
	});

	it("cuts the release, sets the version of package.json and prints the notes", () => {
		const dir = mkdtempSync(join(tmpdir(), "vonall-ci-changelog-"));
		writeFileSync(join(dir, "CHANGELOG.md"), CHANGELOG);
		writeFileSync(join(dir, "package.json"), '{\n\t"name": "app",\n\t"version": "0.3.2"\n}\n');
		const result = run(dir, "release", "v0.3.3", "--date", "2026-02-01");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("- The date picker opens on a phone (!7)");
		expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toContain("## [next]\n\n## [v0.3.3] - 2026-02-01\n");
		expect(readFileSync(join(dir, "package.json"), "utf8")).toBe('{\n\t"name": "app",\n\t"version": "0.3.3"\n}\n');

		const again = run(dir, "release", "v0.3.4", "--date", "2026-02-02");
		expect(again.status).toBe(1);
		expect(again.stderr).toContain("Nothing to release");
	});

	it("proposes the version from the last tag given", () => {
		const dir = mkdtempSync(join(tmpdir(), "vonall-ci-changelog-"));
		writeFileSync(join(dir, "CHANGELOG.md"), CHANGELOG);
		expect(run(dir, "version", "--last", "v0.3.2").stdout.trim()).toBe("v0.3.3");
		expect(run(dir, "version", "--last", "").stdout.trim()).toBe("v0.1.0");
	});
});

describe("what a review found", () => {
	const FENCED = ["# Changelog", "", "## [next]", "### 🚀 Features", "- A deploy script", "", "```sh", "## on the server", "### not a section", "scripts/deploy.sh", "```", "", "### 🛠️ Fixes", "- A fix", "", "## [v1.0.0] - 2026-01-01", "### 🛠️ Fixes", "- Old"].join("\n");

	it("reads a line in a code block as text, not as a heading", () => {
		const { changelog, notes } = cutRelease(FENCED, "v1.1.0", "2026-02-01");
		expect(notes).toBe(["### 🚀 Features", "- A deploy script", "", "```sh", "## on the server", "### not a section", "scripts/deploy.sh", "```", "", "### 🛠️ Fixes", "- A fix"].join("\n"));
		expect(changelog).toContain("## [v1.1.0] - 2026-02-01\n### 🚀 Features");
		expect(changelog.match(/```/g)).toHaveLength(2);
		expect(nextVersion("v1.0.0", FENCED, { features: "minor" })).toBe("v1.1.0");
	});

	it("refuses a fragment with a ## heading, which would end [next]", () => {
		expect(() => foldFragments(FENCED, [{ name: "changelog/a.md", text: "### 🛠️ Fixes\n- One\n\n## Notes\n- Lost" }])).toThrow('changelog/a.md: a fragment has "### " sections only');
		// Inside a code block it is text
		expect(foldFragments(FENCED, [{ name: "changelog/a.md", text: "### 🛠️ Fixes\n- One\n```\n## Notes\n```" }])).toContain("- One\n```\n## Notes\n```");
	});

	it("sets a package's own version and no other", () => {
		expect(withVersion('{\n\t"name": "a",\n\t"version": "1.0.0",\n\t"scripts": { "version": "changeset version" }\n}\n', "1.1.0")).toBe('{\n\t"name": "a",\n\t"version": "1.1.0",\n\t"scripts": { "version": "changeset version" }\n}\n');
		const without = '{\n\t"private": true,\n\t"scripts": { "version": "changeset version" },\n\t"dependencies": { "version": "^2.0.0" }\n}\n';
		expect(withVersion(without, "1.1.0")).toBe(without);
		expect(withVersion('{"description":"the \\"version\\": \\"x\\" of it","version" : "0.0.1"}', "0.0.2")).toBe('{"description":"the \\"version\\": \\"x\\" of it","version" : "0.0.2"}');
	});
});
