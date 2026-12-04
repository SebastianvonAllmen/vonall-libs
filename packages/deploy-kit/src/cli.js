#!/usr/bin/env node
import { resolve } from "node:path";
import { check, sync } from "./index.js";

const USAGE = `vonall-deploy-kit <command> [DIR]

  sync [DIR]     copy the kit's scripts into the repository (default: here); commit them
  check [DIR]    fail when one of them is missing or was changed there, for CI`;

/** @param {string[]} argv */
function main(argv) {
	const [command, dir = "."] = argv;
	const target = resolve(dir);
	if (command === "sync") {
		const { written, kept } = sync(target);
		for (const file of written) console.log(`wrote ${file}`);
		for (const file of kept) console.log(`kept  ${file} (yours)`);
		if (written.length === 0) console.log("Everything is up to date.");
		return 0;
	}
	if (command === "check") {
		const problems = check(target);
		for (const { file, problem } of problems) console.error(`✗ ${file}: ${problem}`);
		if (problems.length > 0) {
			console.error("Run `vonall-deploy-kit sync` and commit; a change belongs into @vonall/deploy-kit.");
			return 1;
		}
		console.log("✓ the kit's scripts are as released");
		return 0;
	}
	console.error(USAGE);
	return command === "--help" || command === "-h" ? 0 : 2;
}

process.exitCode = main(process.argv.slice(2));
