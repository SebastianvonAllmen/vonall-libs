export type StepOptions = {
	cwd?: string;
	env?: NodeJS.ProcessEnv;
	/** The folder of the logs; a new temporary one when left out */
	logDir?: string;
	print?: (line: string) => void;
};

/** The steps `runLocal` runs when none are given, in this order; a script the package.json lacks is skipped. */
export const DEFAULT_STEPS: string[];

/** Runs `pnpm run <script>` with its output in a log file; true when it passed. On failure prints the log's end. */
export function runStep(script: string, options?: StepOptions): boolean;

/** Everything CI checks, locally: the steps in order, stopping at the first failure. True when all passed. */
export function runLocal(options?: Omit<StepOptions, "logDir"> & { steps?: string[] }): boolean;

/** The section under `## [<tag>]` of a changelog. Throws when it is missing or empty. */
export function releaseNotes(changelog: string, tag: string): string;

/** The problems of a Trivy ignore file: an entry without `statement` or `expired_at`, or one that expired. */
export function checkTrivyIgnore(yaml: string, options?: { today?: Date }): string[];

/** The sections of a changelog in the order they are written. */
export const SECTION_ORDER: string[];

/** Sorts the entries of changelog fragments into `## [next]`, each under its `### ` section. */
export function foldFragments(changelog: string, fragments: { name: string; text: string }[]): string;

/** Turns `## [next]` into `## [<version>] - <date>` with a new, empty `## [next]` above. Throws when it is empty. */
export function cutRelease(changelog: string, version: string, date: string): { changelog: string; notes: string };

/** The version after the last tag: the next patch, or the next minor for a feature when `features` is "minor". */
/** A package.json's text with its own (top-level) version set; unchanged when it has none. */
export function withVersion(manifest: string, version: string): string;

export function nextVersion(last: string | null | undefined, changelog: string, options?: { features?: "minor" | "patch"; first?: string }): string;
