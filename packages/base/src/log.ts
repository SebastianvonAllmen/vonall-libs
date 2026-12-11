// A structured logger. Runs anywhere (it only writes to the console), so pages may use it too.

export type LogContext = Record<string, unknown>;

/** The logger every @vonall package takes as its `log` option. */
export type Logger = {
	debug(message: string, context?: LogContext): void;
	info(message: string, context?: LogContext): void;
	warn(message: string, context?: LogContext): void;
	/** `id` ties the entry to what the user was shown (see `@vonall/base/errors`). */
	error(message: string, context?: LogContext, error?: unknown, id?: string): void;
};

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogEntry = {
	level: LogLevel;
	message: string;
	context?: LogContext;
	error?: { name: string; message: string; stack?: string; cause?: unknown } | { value: unknown };
	id?: string;
	timestamp: string;
};

export type LoggerOptions = {
	/**
	 * Readable, coloured lines for a developer's terminal instead of one JSON object per line. A SvelteKit app passes
	 * `dev` from `$app/env`. Default false.
	 */
	pretty?: boolean;
	/** The lowest level written. Default "debug" when pretty, else "info". */
	level?: LogLevel;
	/** Where the entries go instead of the console: a test's array, another transport. */
	write?: (entry: LogEntry) => void;
	/**
	 * Fields added to the context of every entry, asked for each time one is written: who the current request acts
	 * for, read from the app's `AsyncLocalStorage`. They win over the call's own fields of the same name. Undefined
	 * (outside a request) adds nothing; a function that throws adds nothing either, the entry is still written.
	 */
	context?: () => LogContext | undefined;
};

function ambientOf(context: LoggerOptions["context"]): LogContext | undefined {
	try {
		return context?.();
	} catch {
		return undefined;
	}
}

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** An error as plain data, its cause chain included, so it survives JSON. */
export function serializeError(error: unknown): NonNullable<LogEntry["error"]> {
	if (error instanceof Error) {
		const cause = error.cause === undefined ? undefined : serializeError(error.cause);
		return { name: error.name, message: error.message, stack: error.stack, ...(cause ? { cause } : {}) };
	}
	return { value: error };
}

function writeJson(entry: LogEntry) {
	const line = JSON.stringify(entry);
	if (entry.level === "error") console.error(line);
	else if (entry.level === "warn") console.warn(line);
	else console.log(line);
}

const COLOURS: Record<LogLevel, string> = { info: "\x1b[36m", warn: "\x1b[33m", error: "\x1b[31m", debug: "\x1b[90m" };

function writePretty(entry: LogEntry) {
	const time = entry.timestamp.slice(11, 19);
	console.log(`${COLOURS[entry.level]}[${entry.level.toUpperCase()}]\x1b[0m ${time} - ${entry.message}`);
	if (entry.id) console.log(`    ID:      ${entry.id}`);
	if (entry.context) console.log("    Context:", entry.context);
	if (entry.error) console.error("    Error:", entry.error);
}

export function createLogger(options: LoggerOptions = {}): Logger {
	const { pretty = false } = options;
	const write = options.write ?? (pretty ? writePretty : writeJson);
	const lowest = ORDER[options.level ?? (pretty ? "debug" : "info")];

	function log(level: LogLevel, message: string, context?: LogContext, error?: unknown, id?: string) {
		if (ORDER[level] < lowest) return;
		const ambient = ambientOf(options.context);
		const all = ambient ? { ...context, ...ambient } : context;
		write({
			level,
			message,
			...(all ? { context: all } : {}),
			...(error !== undefined && error !== null ? { error: serializeError(error) } : {}),
			...(id ? { id } : {}),
			timestamp: new Date().toISOString(),
		});
	}

	return {
		debug: (message, context) => log("debug", message, context),
		info: (message, context) => log("info", message, context),
		warn: (message, context) => log("warn", message, context),
		error: (message, context, error, id) => log("error", message, context, error, id),
	};
}
