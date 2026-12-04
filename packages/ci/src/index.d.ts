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
