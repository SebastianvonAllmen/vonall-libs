#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_STEPS, checkTrivyIgnore, cutRelease, foldFragments, nextVersion, releaseNotes, runLocal, withVersion } from "./index.js";

const USAGE = `vonall-ci <command>

  local [--steps a,b,c]                    run the package.json scripts CI runs, in order, with logs
                                           (default: ${DEFAULT_STEPS.join(",")})
  release-notes <tag> [--changelog FILE] [--out FILE]
                                           print the changelog section "## [<tag>]"; fails when missing or empty
  trivyignore [FILE]                       every accepted finding of .trivyignore.yaml has a reason and has not expired
  changelog fold [--dir changelog] [--changelog FILE]
                                           sort the fragments (DIR/*.md but README.md) into "## [next]", remove them
  changelog version [--last TAG] [--features minor]
                                           the version after the last tag: next patch, or next minor for a feature
  changelog release <version> [--date YYYY-MM-DD] [--changelog FILE]
                                           turn "## [next]" into the release, set "version" of package.json`;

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

/** @param {string[]} args */
function changelog([action, ...args]) {
	const file = option(args, "changelog") ?? "CHANGELOG.md";
	const text = readFileSync(file, "utf8");
	// A file with Windows line ends keeps them
	const lineEnds = (/** @type {string} */ written) => (text.includes("\r\n") ? written.replace(/\r?\n/g, "\r\n") : written);
	if (action === "fold") {
		const dir = option(args, "dir") ?? "changelog";
		const names = existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".md") && name.toLowerCase() !== "readme.md").sort() : [];
		if (names.length === 0) {
			console.log(`No fragments in ${dir}/`);
			return 0;
		}
		writeFileSync(file, lineEnds(foldFragments(text, names.map((name) => ({ name: join(dir, name), text: readFileSync(join(dir, name), "utf8") })))));
		for (const name of names) {
			unlinkSync(join(dir, name));
			console.log(`folded ${join(dir, name)}`);
		}
		return 0;
	}
	if (action === "version") {
		const given = option(args, "last");
		let last = given;
		if (last === undefined) {
			const described = spawnSync("git", ["describe", "--tags", "--abbrev=0"], { encoding: "utf8" });
			last = described.stdout;
			// Also in a shallow clone, where the tags are out of reach: then name the last one with --last
			if (described.status !== 0) console.error("No tag in reach of HEAD: taking this for the first release (give the last tag with --last otherwise)");
		}
		console.log(nextVersion(last, text, { features: option(args, "features") === "minor" ? "minor" : "patch" }));
		return 0;
	}
	if (action === "release") {
		const version = args[0];
		if (!version || version.startsWith("--")) throw new Error("changelog release needs the version");
		const now = new Date();
		const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
		const release = cutRelease(text, version, option(args, "date") ?? today);
		writeFileSync(file, lineEnds(release.changelog));
		// The version without its v, in place: the file keeps its formatting
		if (existsSync("package.json")) {
			const manifest = readFileSync("package.json", "utf8");
			writeFileSync("package.json", withVersion(manifest, version.slice(1)));
		}
		console.log(release.notes);
		return 0;
	}
	throw new Error("changelog needs fold, version or release");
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
	if (command === "changelog") return changelog(args);
	console.log(USAGE);
	return command === undefined || command === "help" || command === "--help" ? 0 : 1;
}

try {
	process.exitCode = main(process.argv.slice(2));
} catch (error) {
	console.error(`✗ ${error instanceof Error ? error.message : error}`);
	process.exitCode = 1;
}
