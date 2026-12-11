import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createErrors } from "./errors.js";
import { startJob } from "./jobs.js";
import { createLogger, type LogContext, type LogEntry } from "./log.js";
import { backoffDelays, fetchWithRetry, isTransientStatus, retry, ServiceUnavailableError, type Attempt } from "./retry.js";
import { readSecret, requireSecret } from "./secrets.js";

function capture(options: { level?: LogEntry["level"]; context?: () => LogContext | undefined } = {}) {
	const entries: LogEntry[] = [];
	return { entries, log: createLogger({ ...options, write: (entry) => entries.push(entry) }) };
}

describe("readSecret", () => {
	const dir = mkdtempSync(join(tmpdir(), "vonall-base-"));

	it("reads the file, trimmed, before the variable", () => {
		const file = join(dir, "key");
		writeFileSync(file, "from-file\n");
		expect(readSecret("KEY", { KEY_FILE: file, KEY: "from-env" })).toBe("from-file");
	});

	it("falls back to the variable, and to undefined when neither is set", () => {
		expect(readSecret("KEY", { KEY: "from-env" })).toBe("from-env");
		expect(readSecret("KEY", { KEY: "" })).toBeUndefined();
		expect(readSecret("KEY", {})).toBeUndefined();
	});

	it("throws for a named file it cannot read, instead of taking the variable", () => {
		expect(() => readSecret("KEY", { KEY_FILE: join(dir, "missing"), KEY: "from-env" })).toThrow(/Cannot read KEY_FILE/);
	});

	it("requireSecret says how to give a missing secret", () => {
		expect(requireSecret("KEY", { KEY: "x" })).toBe("x");
		expect(() => requireSecret("KEY", {})).toThrow(/KEY_FILE/);
	});
});

describe("createLogger", () => {
	it("writes the message, the context, the id and the error with its cause", () => {
		const { entries, log } = capture();
		log.error("Sending failed", { to: "a@example.org" }, new Error("smtp down", { cause: new Error("ECONNREFUSED") }), "id-1");
		expect(entries[0]).toMatchObject({
			level: "error",
			message: "Sending failed",
			context: { to: "a@example.org" },
			id: "id-1",
			error: { name: "Error", message: "smtp down", cause: { message: "ECONNREFUSED" } },
		});
		expect(JSON.parse(JSON.stringify(entries[0])).error.cause.message).toBe("ECONNREFUSED");
	});

	it("keeps what was thrown when it is no Error", () => {
		const { entries, log } = capture();
		log.error("Odd", undefined, "a string");
		expect(entries[0].error).toEqual({ value: "a string" });
	});

	it("leaves debug out unless asked for", () => {
		const quiet = capture();
		quiet.log.debug("detail");
		quiet.log.info("fact");
		expect(quiet.entries.map((e) => e.level)).toEqual(["info"]);
		const loud = capture({ level: "debug" });
		loud.log.debug("detail");
		expect(loud.entries).toHaveLength(1);
	});

	it("adds the fields of `context` to every entry, over the call's own of the same name", () => {
		let actor: LogContext | undefined = { actor: { userId: "u1", impersonatedBy: "a1" } };
		const { entries, log } = capture({ context: () => actor });
		log.info("Step finished", { contractId: 12, actor: "forged" });
		log.warn("No context of its own");
		actor = undefined;
		log.info("Outside a request", { contractId: 13 });
		log.info("Nothing at all");
		expect(entries.map((e) => e.context)).toEqual([
			{ contractId: 12, actor: { userId: "u1", impersonatedBy: "a1" } },
			{ actor: { userId: "u1", impersonatedBy: "a1" } },
			{ contractId: 13 },
			undefined,
		]);
	});

	it("still writes the entry when `context` throws", () => {
		const { entries, log } = capture({
			context: () => {
				throw new Error("no store");
			},
		});
		log.info("Started", { port: 3000 });
		expect(entries[0].context).toEqual({ port: 3000 });
	});

	it("writes one JSON line per entry to the console by default", () => {
		const out = vi.spyOn(console, "log").mockImplementation(() => {});
		createLogger().info("started", { port: 3000 });
		expect(JSON.parse(out.mock.calls[0][0] as string)).toMatchObject({ level: "info", message: "started", context: { port: 3000 } });
		out.mockRestore();
	});
});

describe("retry", () => {
	const sleep = vi.fn(async () => {});
	const failing = (transient: boolean): Attempt<string> => ({ ok: false, transient, error: new Error("x") });

	it("retries server errors and too many requests, not refused requests", () => {
		expect([500, 502, 503, 504, 429].every(isTransientStatus)).toBe(true);
		expect([400, 401, 404, 422].some(isTransientStatus)).toBe(false);
	});

	it("waits 1 s, then 3 s between three attempts", () => {
		expect(backoffDelays(3)).toEqual([1000, 3000]);
		expect(backoffDelays(1)).toEqual([]);
	});

	it("tries again after transient failures until one succeeds", async () => {
		const attempt = vi.fn<() => Promise<Attempt<string>>>().mockResolvedValueOnce(failing(true)).mockResolvedValueOnce({ ok: true, value: "pdf" });
		expect(await retry(attempt, [1000, 3000], sleep)).toEqual({ ok: true, value: "pdf" });
		expect(attempt).toHaveBeenCalledTimes(2);
		expect(sleep).toHaveBeenCalledWith(1000);
	});

	it("stops at a failure that will not pass by itself", async () => {
		const attempt = vi.fn(async () => failing(false));
		expect((await retry(attempt, [1000, 3000], sleep)).ok).toBe(false);
		expect(attempt).toHaveBeenCalledTimes(1);
	});

	it("gives up after the last attempt", async () => {
		const attempt = vi.fn(async () => failing(true));
		expect(await retry(attempt, [1, 1], sleep)).toMatchObject({ ok: false, transient: true });
		expect(attempt).toHaveBeenCalledTimes(3);
	});
});

describe("fetchWithRetry", () => {
	it("logs the address without its query and login", async () => {
		const warn = vi.fn();
		const failing = vi.fn(async () => new Response("", { status: 503 }));
		await expect(fetchWithRetry("PDF", "https://user:pw@pdf.example/x?token=secret#part", {}, { fetch: failing, sleep: async () => {}, attempts: 2, log: { warn } as never })).rejects.toThrow();
		expect(warn).toHaveBeenCalled();
		expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret|pw@/);
		expect(warn.mock.calls[0][1]).toEqual({ url: "https://pdf.example/x" });
	});

	const sleep = async () => {};

	it("returns a refused request at once: a 4xx will not pass by itself", async () => {
		const fake = vi.fn(async () => new Response("no", { status: 422 }));
		const response = await fetchWithRetry("PDF", "https://pdf.example/x", {}, { fetch: fake, sleep });
		expect(response.status).toBe(422);
		expect(fake).toHaveBeenCalledTimes(1);
	});

	it("tries a 503 again and returns the answer that came", async () => {
		const { entries, log } = capture();
		const fake = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response("ok"));
		const response = await fetchWithRetry("PDF", "https://pdf.example/x", { method: "POST" }, { fetch: fake, sleep, log });
		expect(await response.text()).toBe("ok");
		expect(entries[0].message).toBe("PDF: HTTP 503, attempt 1 of 3");
		expect(fake.mock.calls[0][1]).toMatchObject({ method: "POST" });
	});

	it("throws ServiceUnavailableError with the last status after the last attempt", async () => {
		const fake = vi.fn(async () => new Response("", { status: 500 }));
		const error = await fetchWithRetry("Signing", "https://sign.example", {}, { fetch: fake, sleep, attempts: 2 }).catch((e) => e);
		expect(error).toBeInstanceOf(ServiceUnavailableError);
		expect(error).toMatchObject({ service: "Signing", status: 500 });
		expect(fake).toHaveBeenCalledTimes(2);
	});

	it("counts a network error as transient and keeps it as the cause", async () => {
		const down = new TypeError("fetch failed");
		const fake = vi.fn(async () => {
			throw down;
		});
		const error = await fetchWithRetry("PDF", "https://pdf.example", {}, { fetch: fake, sleep }).catch((e) => e);
		expect(error).toMatchObject({ service: "PDF", status: null, cause: down });
		expect(fake).toHaveBeenCalledTimes(3);
	});
});

describe("startJob", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("runs every interval, and at start only when asked", async () => {
		vi.useFakeTimers();
		const run = vi.fn();
		const job = startJob({ name: "tick", everyMs: 1000, run });
		expect(run).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2500);
		expect(run).toHaveBeenCalledTimes(2);
		job.stop();
		const eager = startJob({ name: "eager", everyMs: 1000, run: vi.fn(), runAtStart: true });
		eager.stop();
	});

	it("starts once per name: a second start returns the first job", async () => {
		vi.useFakeTimers();
		const first = vi.fn();
		const second = vi.fn();
		const job = startJob({ name: "once", everyMs: 1000, run: first });
		expect(startJob({ name: "once", everyMs: 1000, run: second })).toBe(job);
		await vi.advanceTimersByTimeAsync(1000);
		expect(first).toHaveBeenCalledTimes(1);
		expect(second).not.toHaveBeenCalled();
		job.stop();
	});

	it("skips a run that is due while the last one is still going", async () => {
		vi.useFakeTimers();
		let finish = () => {};
		const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		const job = startJob({ name: "slow", everyMs: 1000, run });
		await vi.advanceTimersByTimeAsync(3500);
		expect(run).toHaveBeenCalledTimes(1);
		finish();
		await vi.advanceTimersByTimeAsync(1000);
		expect(run).toHaveBeenCalledTimes(2);
		job.stop();
	});

	it("logs a run that throws and keeps going", async () => {
		vi.useFakeTimers();
		const { entries, log } = capture();
		const run = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(undefined);
		const job = startJob({ name: "flaky", everyMs: 1000, run, log });
		await vi.advanceTimersByTimeAsync(2000);
		expect(run).toHaveBeenCalledTimes(2);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ message: "Job flaky failed", error: { message: "db down" } });
		job.stop();
	});

	it("stops", async () => {
		vi.useFakeTimers();
		const run = vi.fn();
		startJob({ name: "stopped", everyMs: 1000, run }).stop();
		await vi.advanceTimersByTimeAsync(3000);
		expect(run).not.toHaveBeenCalled();
	});
});

describe("createErrors", () => {
	it("logs the cause under the id the user is shown", () => {
		const { entries, log } = capture();
		const { problem } = createErrors(log);
		const shown = problem("Could not save.", new Error("unique violation"), { boat: 3 }, 409);
		expect(shown).toMatchObject({ status: 409, message: "Could not save." });
		expect(entries[0]).toMatchObject({ id: shown.id, context: { boat: 3 }, error: { message: "unique violation" } });
	});

	it("logAndError stops the request with the message, the id and the status, 404 by default", () => {
		const { entries, log } = capture();
		const { logAndError } = createErrors(log);
		let thrown: { status: number; body: { message: string; id: string; timestamp: string } } | undefined;
		try {
			logAndError("Not found.", new Error("no row"));
		} catch (e) {
			thrown = e as typeof thrown;
		}
		expect(thrown?.status).toBe(404);
		expect(thrown?.body).toMatchObject({ message: "Not found.", id: entries[0].id });
	});
});
