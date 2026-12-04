// What an infrastructure repository takes from the kit: the scripts, copied in and kept equal.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Where the kit's files lie in this package. */
export const KIT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "kit");

/** The files a repository holds as they are in the kit, by their path in both. */
export const KIT_FILES = [
	"scripts/deploy.sh",
	"scripts/install-deploy-timer.sh",
	"scripts/restore.sh",
	"scripts/backup-restore-test.sh",
	"ops/db-backup/backup.sh",
];

/** Starting points a repository changes to its needs: written once, never overwritten, not checked. */
export const KIT_EXAMPLES = ["ops/backup/daily.conf", "ops/backup/monthly.conf"];

/**
 * Copies the kit's files into a repository; the examples only where there is none yet.
 * @param {string} dir the repository
 * @returns {{ written: string[], kept: string[] }} what changed, and the examples left as they are
 */
export function sync(dir) {
	const written = [];
	const kept = [];
	for (const file of [...KIT_FILES, ...KIT_EXAMPLES]) {
		const from = join(KIT_DIR, file);
		const to = join(dir, file);
		if (KIT_EXAMPLES.includes(file) && existsSync(to)) {
			kept.push(file);
			continue;
		}
		if (existsSync(to) && readFileSync(to).equals(readFileSync(from))) continue;
		mkdirSync(dirname(to), { recursive: true });
		copyFileSync(from, to);
		if (file.endsWith(".sh")) chmodSync(to, 0o755);
		written.push(file);
	}
	return { written, kept };
}

/**
 * The kit's files a repository does not hold, or holds changed.
 * @param {string} dir the repository
 * @returns {{ file: string, problem: "missing" | "changed" }[]}
 */
export function check(dir) {
	/** @type {{ file: string, problem: "missing" | "changed" }[]} */
	const problems = [];
	for (const file of KIT_FILES) {
		const to = join(dir, file);
		if (!existsSync(to)) problems.push({ file, problem: "missing" });
		else if (!readFileSync(to).equals(readFileSync(join(KIT_DIR, file)))) problems.push({ file, problem: "changed" });
	}
	return problems;
}
