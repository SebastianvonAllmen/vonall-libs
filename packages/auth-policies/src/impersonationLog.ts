// An impersonation is the session better-auth creates for the admin as the user. It is written to the log when it
// starts and when it ends; the entries are derived from that session. Pure.

/** Why an impersonation ended. */
export type ImpersonationEndReason =
	/** The admin went back to their own login */
	| "stopped"
	/** The admin signed out while impersonating */
	| "signed-out"
	/** Its time ran out */
	| "expired"
	/** Its session was deleted another way: revoked, or an account was deleted */
	| "ended";

/** The better-auth endpoints that end an impersonation by the admin's own doing. */
export const IMPERSONATION_STOP = "/admin/stop-impersonating";
export const IMPERSONATION_SIGN_OUT = "/sign-out";

export type ImpersonationSession = {
	id: string;
	userId: string;
	impersonatedBy?: string | null;
	createdAt: Date | string;
	expiresAt: Date | string;
};

export type ImpersonationLogEntry = {
	event: "impersonation.start" | "impersonation.end";
	/** Pairs the start with its end */
	sessionId: string;
	/** The admin who impersonates */
	adminId: string;
	/** The user they act as */
	userId: string;
	/** Start: when it runs out at the latest */
	expiresAt?: string;
	reason?: ImpersonationEndReason;
	/** End: when it ended; for one that ran out this is earlier than the entry */
	endedAt?: string;
	/** End: the better-auth endpoint that deleted the session, or whatever else the app names */
	via?: string;
};

export type ImpersonationLogOptions = {
	/** How long an impersonation lasts at most, counted from its start. Give better-auth's `impersonationSessionDuration` the same. Default: an hour. */
	seconds?: number;
};

/** The rules of how long an impersonation lasts, and its log entries. */
export function impersonationLog(options: ImpersonationLogOptions = {}) {
	const seconds = options.seconds ?? 60 * 60;

	/**
	 * When an impersonation runs out: `seconds` after its start. The session's own expiry is not enough, better-auth
	 * would move it for a browser that drops the cookie saying not to.
	 */
	function runsOutAt(session: Pick<ImpersonationSession, "createdAt" | "expiresAt">): Date {
		const afterStart = new Date(session.createdAt).getTime() + seconds * 1000;
		const ends = [afterStart, new Date(session.expiresAt).getTime()].filter((time) => !Number.isNaN(time));
		// Without a readable start and end it has run out: the beginning of time
		return new Date(ends.length > 0 ? Math.min(...ends) : 0);
	}

	/** Whether a session is an impersonation that ran out. */
	function ranOut(session: ImpersonationSession, now: Date = new Date()): boolean {
		return !!session.impersonatedBy && runsOutAt(session).getTime() <= now.getTime();
	}

	/** The start entry of a new session, or null when the session is no impersonation. */
	function startEntry(session: ImpersonationSession): ImpersonationLogEntry | null {
		if (!session.impersonatedBy) return null;
		return {
			event: "impersonation.start",
			sessionId: session.id,
			adminId: session.impersonatedBy,
			userId: session.userId,
			expiresAt: runsOutAt(session).toISOString(),
		};
	}

	/**
	 * The end entry of a deleted session, or null when the session was no impersonation. `via` is the better-auth
	 * endpoint that deleted it, or what else did.
	 */
	function endEntry(session: ImpersonationSession, via: string | undefined, now: Date = new Date()): ImpersonationLogEntry | null {
		if (!session.impersonatedBy) return null;
		// One that ran out is expired whatever deletes its session afterwards
		const over = ranOut(session, now);
		const reason: ImpersonationEndReason = over ? "expired" : via === IMPERSONATION_STOP ? "stopped" : via === IMPERSONATION_SIGN_OUT ? "signed-out" : "ended";
		return {
			event: "impersonation.end",
			sessionId: session.id,
			adminId: session.impersonatedBy,
			userId: session.userId,
			reason,
			endedAt: (over ? runsOutAt(session) : now).toISOString(),
			...(via ? { via } : {}),
		};
	}

	return { seconds, runsOutAt, ranOut, startEntry, endEntry };
}
