// Jobs that run every so often inside the app's own process: no queue, no cron.
import type { Logger } from "./log.js";

export type JobOptions = {
	/** Unique in the process: a second start under the same name does nothing. */
	name: string;
	everyMs: number;
	/** The work. A run that throws is logged and the next one still happens. */
	run: () => unknown | Promise<unknown>;
	/** Also run once at start, for what came due while the app was not running. Default false. */
	runAtStart?: boolean;
	log?: Pick<Logger, "error">;
};

export type Job = {
	/** Runs the job now, unless a run is still going; resolves when that run is over. */
	runNow(): Promise<void>;
	stop(): void;
};

// On globalThis, so a dev server that reloads its hooks keeps the first timer instead of adding one per reload
const REGISTRY = Symbol.for("@vonall/base jobs");
type Scope = { [REGISTRY]?: Map<string, Job> };

/**
 * Starts a job once per process. Runs never overlap: one that is due while the last is still going is skipped. The
 * timer does not keep the process alive.
 */
export function startJob(options: JobOptions): Job {
	const { name, everyMs, run, runAtStart = false, log } = options;
	const scope = globalThis as Scope;
	const jobs = (scope[REGISTRY] ??= new Map());
	const existing = jobs.get(name);
	if (existing) return existing;

	let running = false;
	async function runNow(): Promise<void> {
		if (running) return;
		running = true;
		try {
			await run();
		} catch (error) {
			if (log) log.error(`Job ${name} failed`, undefined, error);
			else console.error(`Job ${name} failed`, error);
		} finally {
			running = false;
		}
	}

	const timer = setInterval(runNow, everyMs);
	timer.unref?.();
	const job: Job = {
		runNow,
		stop() {
			clearInterval(timer);
			jobs.delete(name);
		},
	};
	jobs.set(name, job);
	if (runAtStart) void runNow();
	return job;
}
