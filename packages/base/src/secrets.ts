import { readFileSync } from "node:fs";

/**
 * Reads a secret from `<NAME>_FILE` (a file path, e.g. a Docker secret mounted at /run/secrets/<name>) when set, else
 * from the environment variable `<NAME>` itself. The file's content is trimmed, so a trailing newline does not become
 * part of the secret. Returns undefined when neither is set, so callers keep their own fallbacks. A file that is
 * named but cannot be read throws: a typo must not silently fall back to another secret.
 *
 * Reads `process.env`, so it also works in seeds, scripts and tests, where SvelteKit's `$app/env` does not.
 */
export function readSecret(name: string, env: Record<string, string | undefined> = process.env): string | undefined {
	const file = env[`${name}_FILE`];
	if (file) {
		try {
			return readFileSync(file, "utf8").trim();
		} catch (error) {
			throw new Error(`Cannot read ${name}_FILE (${file}): ${(error as Error).message}`, { cause: error });
		}
	}
	return env[name] || undefined;
}

/** `readSecret`, for a secret the app cannot start without. */
export function requireSecret(name: string, env: Record<string, string | undefined> = process.env): string {
	const secret = readSecret(name, env);
	if (!secret) throw new Error(`${name} is not set: give it as ${name} or as a file through ${name}_FILE`);
	return secret;
}
