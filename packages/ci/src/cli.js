#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_STEPS, checkTrivyIgnore, releaseNotes, runLocal } from "./index.js";

const USAGE = `vonall-ci <command>

  local [--steps a,b,c]                    run the package.json scripts CI runs, in order, with logs
                                           (default: ${DEFAULT_STEPS.join(",")})
  release-notes <tag> [--changelog FILE] [--out FILE]
                                           print the changelog section "## [<tag>]"; fails when missing or empty
  trivyignore [FILE]                       every accepted finding of .trivyignore.yaml has a reason and has not expired`;

/**
 * `--name value` from the arguments.
 * @param {string[]} args
 * @param {string} name
 * @returns {string | undefined}
 */
function option(args, name) {
	const i = args.indexOf(`--${name}`);
	return i === -1 ? undefined : args[i + 1];
}

/** @param {string[]} argv */
function main(argv) {
	const [command, ...args] = argv;
	if (command === "local") {
		const steps = option(args, "steps")?.split(",").map((s) => s.trim()).filter(Boolean);
		if (!runLocal({ steps })) return 1;
		console.log("✓ everything CI checks passed locally");
		return 0;
	}
	if (command === "release-notes") {
		const tag = args[0];
		if (!tag || tag.startsWith("--")) throw new Error("release-notes needs the tag");
		const notes = releaseNotes(readFileSync(option(args, "changelog") ?? "CHANGELOG.md", "utf8"), tag);
		const out = option(args, "out");
		if (out) writeFileSync(out, `${notes}\n`);
		else console.log(notes);
		return 0;
	}
	if (command === "trivyignore") {
		const file = args[0] ?? ".trivyignore.yaml";
		if (!existsSync(file)) {
			console.log(`✓ ${file}: no accepted findings`);
			return 0;
		}
		const problems = checkTrivyIgnore(readFileSync(file, "utf8"));
		for (const problem of problems) console.log(`✗ ${file}: ${problem}`);
		if (problems.length === 0) console.log(`✓ ${file}`);
		return problems.length === 0 ? 0 : 1;
	}
	console.log(USAGE);
	return command === undefined || command === "help" || command === "--help" ? 0 : 1;
}

try {
	process.exitCode = main(process.argv.slice(2));
} catch (error) {
	console.error(`✗ ${error instanceof Error ? error.message : error}`);
	process.exitCode = 1;
}
