// Errors a person sees: logged in full under an id, shown as a message with that id, so support can find the log
// entry from a screenshot. For a SvelteKit app whose App.Error is { message, id, timestamp }.
import { error } from "@sveltejs/kit";
import type { LogContext, Logger } from "./log.js";

export type Problem = { status: number; message: string; id: string; timestamp: string };

export type Errors = {
	/** Logs the cause under a new id and returns what the user is told. For code that returns errors (a Result). */
	problem(userMessage: string, cause: unknown, context?: LogContext, status?: number): Problem;
	/** Logs the cause and stops the request with SvelteKit's `error()`. The status defaults to 404. */
	logAndError(userMessage: string, cause: unknown, context?: LogContext, status?: number): never;
};

export function createErrors(log: Pick<Logger, "error">): Errors {
	function problem(userMessage: string, cause: unknown, context?: LogContext, status = 404): Problem {
		const id = crypto.randomUUID();
		log.error(userMessage, context, cause, id);
		return { status, message: userMessage, id, timestamp: new Date().toISOString() };
	}
	return {
		problem,
		logAndError(userMessage, cause, context, status) {
			const { status: code, ...body } = problem(userMessage, cause, context, status);
			// The body's shape is the Product's App.Error
			error(code, body as never);
		},
	};
}
