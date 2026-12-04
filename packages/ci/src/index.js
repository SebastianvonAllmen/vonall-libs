// What a pipeline checks, as functions; src/cli.js is the same as commands.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The steps `runLocal` runs when none are given, in this order; a script the package.json lacks is skipped. */
export const DEFAULT_STEPS = ["check", "lint", "test:unit", "test:db", "build", "test:e2e"];

/**
 * Runs `pnpm run <script>` with its output in a log file; true when it passed. On failure prints the log's end.
 * @param {string} script
 * @param {import("./index.js").StepOptions} [options]
 */
export function runStep(script, { cwd = process.cwd(), env = process.env, logDir, print = console.log } = {}) {
	const dir = logDir ?? mkdtempSync(join(tmpdir(), "ci-local-"));
	const started = Date.now();
	const result = spawnSync("pnpm", ["run", script], { cwd, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	const log = join(dir, `${script.replace(/[^a-z0-9]+/gi, "-")}.log`);
	writeFileSync(log, `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? `\n${result.error.message}` : ""}`);
	const seconds = Math.round((Date.now() - started) / 1000);
	const ok = result.status === 0;
	print(`${ok ? "✓" : "✗"} ${script} (${seconds}s)`);
	if (!ok) print(readFileSync(log, "utf8").split("\n").slice(-40).join("\n") + `\n  full log: ${log}`);
	return ok;
}

/**
 * Everything CI checks, run locally first: the steps in order, each with its log in a temporary folder, stopping at
 * the first failure. True when all passed.
 * @param {Omit<import("./index.js").StepOptions, "logDir"> & { steps?: string[] }} [options]
 */
export function runLocal({ steps = DEFAULT_STEPS, cwd = process.cwd(), env = process.env, print = console.log } = {}) {
	const scripts = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")).scripts ?? {};
	const logDir = mkdtempSync(join(tmpdir(), "ci-local-"));
	for (const step of steps.filter((s) => s in scripts)) {
		if (!runStep(step, { cwd, env, logDir, print })) return false;
	}
	return true;
}

/**
 * The section of a changelog for one release: what stands under `## [<tag>]` up to the next `## ` heading. Throws
 * when the heading is missing or the section empty, so a release is never published without its notes.
 * @param {string} changelog
 * @param {string} tag
 */
export function releaseNotes(changelog, tag) {
	const lines = changelog.split(/\r?\n/);
	const start = lines.findIndex((line) => line.startsWith(`## [${tag}]`));
	if (start === -1) throw new Error(`No "## [${tag}]" heading in the changelog`);
	let end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
	if (end === -1) end = lines.length;
	const notes = lines.slice(start + 1, end).join("\n").trim();
	if (!notes) throw new Error(`The section "## [${tag}]" of the changelog is empty`);
	return notes;
}

/**
 * Checks a Trivy ignore file (.trivyignore.yaml): every accepted finding needs `statement` (why, who decided) and
 * `expired_at`, a date; one that expired is reported too. Returns the problems, empty when there are none.
 * @param {string} yaml
 * @param {{ today?: Date }} [options]
 */
export function checkTrivyIgnore(yaml, { today = new Date() } = {}) {
	const day = today.toISOString().slice(0, 10);
	/** @type {string[]} */
	const problems = [];
	/** @type {{ id: string, fields: Record<string, string> }[]} */
	const entries = [];
	for (const raw of yaml.split(/\r?\n/)) {
		const line = raw.replace(/\s+#.*$/, "");
		const start = line.match(/^\s*-\s+id:\s*(.+?)\s*$/);
		if (start) {
			entries.push({ id: unquote(start[1]), fields: {} });
			continue;
		}
		const field = line.match(/^\s+([a-z_]+):\s*(.*?)\s*$/);
		const last = entries.at(-1);
		if (field && last) last.fields[field[1]] = unquote(field[2]);
	}
	for (const { id, fields } of entries) {
		if (!fields.statement) problems.push(`${id}: needs a statement (why it is accepted, who decided)`);
		if (!fields.expired_at) problems.push(`${id}: needs expired_at`);
		else if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.expired_at) || Number.isNaN(Date.parse(fields.expired_at))) {
			problems.push(`${id}: expired_at must be a date like 2027-01-31, got "${fields.expired_at}"`);
		} else if (fields.expired_at < day) problems.push(`${id}: expired on ${fields.expired_at}; fix it or decide again`);
	}
	return problems;
}

/** @param {string} value */
function unquote(value) {
	return value.replace(/^(["'])(.*)\1$/, "$2");
}

export { SECTION_ORDER, cutRelease, foldFragments, nextVersion, withVersion } from "./changelog.js";
