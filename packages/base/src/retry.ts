// When a call to another service is tried again: only on failures that may pass by themselves (network errors,
// timeouts, 5xx, 429), never on a refused request (4xx). Runs anywhere.
import type { Logger } from "./log.js";

export function isTransientStatus(status: number): boolean {
	return status === 429 || status >= 500;
}

/** Waits before the 2nd, 3rd, … attempt: 1 s, 3 s, 9 s, … */
export function backoffDelays(attempts: number, firstMs = 1000, factor = 3): number[] {
	return Array.from({ length: Math.max(0, attempts - 1) }, (_, i) => firstMs * factor ** i);
}

export type Attempt<T> = { ok: true; value: T } | { ok: false; transient: boolean; error: unknown };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs an attempt up to `delays.length + 1` times, waiting in between, as long as it fails transiently. Returns the
 * last attempt.
 */
export async function retry<T>(attempt: () => Promise<Attempt<T>>, delays: number[], sleep: (ms: number) => Promise<void> = wait): Promise<Attempt<T>> {
	let result = await attempt();
	for (const delay of delays) {
		if (result.ok || !result.transient) break;
		await sleep(delay);
		result = await attempt();
	}
	return result;
}

/** The service could not be reached, or kept failing on its side, through all attempts. */
export class ServiceUnavailableError<Service extends string = string> extends Error {
	readonly service: Service;
	/** The last HTTP status, null when no answer came (network error, timeout) */
	readonly status: number | null;

	constructor(service: Service, status: number | null, options?: { cause?: unknown }) {
		super(`${service} unavailable${status ? ` (HTTP ${status})` : ""}`, options);
		this.name = "ServiceUnavailableError";
		this.service = service;
		this.status = status;
	}
}

export type FetchWithRetryOptions = {
	/** How often the request is made at most. Default 3. */
	attempts?: number;
	/** The timeout of each attempt. Default 60 s. */
	timeoutMs?: number;
	/** Where failed attempts are reported. */
	log?: Pick<Logger, "warn">;
	/** For tests: the fetch and the wait between attempts. */
	fetch?: typeof fetch;
	sleep?: (ms: number) => Promise<void>;
};

function withoutSecrets(url: string): string {
	try {
		const parsed = new URL(url);
		return `${parsed.origin}${parsed.pathname}`;
	} catch {
		return url.split(/[?#]/)[0];
	}
}

/**
 * fetch with a timeout per attempt, tried again on network errors, timeouts, 5xx and 429. Returns the response of a
 * successful or refused (4xx) request; throws ServiceUnavailableError when the last attempt still failed transiently.
 * `service` names the other side for people: it is in the error and in the log.
 */
export async function fetchWithRetry<Service extends string>(service: Service, url: string, init: RequestInit = {}, options: FetchWithRetryOptions = {}): Promise<Response> {
	const { attempts = 3, timeoutMs = 60_000, log, sleep } = options;
	const doFetch = options.fetch ?? fetch;
	// For the log without its query and login, where keys and tokens travel
	const logged = withoutSecrets(url);
	let attemptNr = 0;
	const result = await retry<Response>(
		async () => {
			attemptNr++;
			try {
				const response = await doFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
				if (isTransientStatus(response.status)) {
					log?.warn(`${service}: HTTP ${response.status}, attempt ${attemptNr} of ${attempts}`, { url: logged });
					return { ok: false, transient: true, error: new ServiceUnavailableError(service, response.status) };
				}
				return { ok: true, value: response };
			} catch (error) {
				log?.warn(`${service}: request failed, attempt ${attemptNr} of ${attempts}`, { url: logged, error });
				return { ok: false, transient: true, error: new ServiceUnavailableError(service, null, { cause: error }) };
			}
		},
		backoffDelays(attempts),
		sleep,
	);
	if (result.ok) return result.value;
	throw result.error;
}
