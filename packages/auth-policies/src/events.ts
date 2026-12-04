/**
 * Logins and changes to how an account logs in, for the log, whether they succeed or fail. The entries are derived
 * from the better-auth call that made them: its path, the session it was made with or started, and its error.
 * Users are named by id, never by email; the only personal data is the address the call came from, if given.
 */

export type AuthEventName =
	| "auth.login"
	| "auth.logout"
	| "auth.signup"
	| "auth.password.changed"
	| "auth.password.set"
	| "auth.password.reset-requested"
	| "auth.password.reset"
	| "auth.email.change-requested"
	| "auth.two-factor.setup-started"
	| "auth.two-factor.enabled"
	| "auth.two-factor.disabled"
	| "auth.two-factor.backup-codes"
	| "auth.account.linked"
	| "auth.account.unlinked"
	| "auth.account.deleted"
	| "auth.sessions.revoked"
	| "auth.role.changed"
	| "auth.admin";

/** How a login proved who it is */
export type LoginMethod = "password" | "provider" | "second-factor";

const LOGINS: Record<string, LoginMethod> = {
	"/sign-in/email": "password",
	// The social providers
	"/callback/:id": "provider",
	// genericOAuth
	"/oauth2/callback/:providerId": "provider",
	"/two-factor/verify-totp": "second-factor",
	"/two-factor/verify-backup-code": "second-factor",
	"/two-factor/verify-otp": "second-factor",
};

// With a provider's id token this logs in at once; without one it only sends the browser to the provider, and the
// callback is the login
const SOCIAL_START = "/sign-in/social";

const ACCOUNT_CHANGES: Record<string, AuthEventName> = {
	"/sign-out": "auth.logout",
	"/sign-up/email": "auth.signup",
	"/change-password": "auth.password.changed",
	"/set-password": "auth.password.set",
	"/request-password-reset": "auth.password.reset-requested",
	"/reset-password": "auth.password.reset",
	"/change-email": "auth.email.change-requested",
	"/two-factor/enable": "auth.two-factor.setup-started",
	"/two-factor/disable": "auth.two-factor.disabled",
	"/two-factor/generate-backup-codes": "auth.two-factor.backup-codes",
	"/unlink-account": "auth.account.unlinked",
	"/delete-user": "auth.account.deleted",
	"/revoke-session": "auth.sessions.revoked",
	"/revoke-sessions": "auth.sessions.revoked",
	"/revoke-other-sessions": "auth.sessions.revoked",
};

/** What the log needs of a better-auth call, taken from its context once it has answered */
export type AuthCall = {
	/** The endpoint's path as better-auth declares it, e.g. "/callback/:id" */
	path: string;
	/** The user of the session the call came with: none for a login */
	callerUserId?: string;
	/** The session the call started, as the plugins' hooks have not yet changed it */
	newSession?: { userId: string; twoFactorEnabled: boolean };
	/** The answer, when it was an error or a redirect */
	status?: number;
	code?: string;
	/** Where a redirect sends the browser: a provider login that failed goes to `?error=…` */
	location?: string;
	/** The user an admin call is about (its body's userId) */
	targetUserId?: string;
	ip?: string;
};

export type AuthEventEntry = {
	event: AuthEventName;
	outcome: "ok" | "failed";
	/** The better-auth endpoint, or the app's function */
	via: string;
	/** Who: the user who logged in, or whose session made the call */
	userId?: string;
	/** Whom an admin call was about */
	targetUserId?: string;
	method?: LoginMethod;
	/** The password was right, the code of the second factor is still asked for */
	secondFactorPending?: true;
	/** The role given or taken away */
	role?: string;
	/** Why it failed: better-auth's error code, or the HTTP status */
	reason?: string;
	ip?: string;
};

export type AuthEventsOptions = {
	/** More endpoints that log in, by path, e.g. a plugin's: `{ "/magic-link/verify": "provider" }`. */
	logins?: Record<string, LoginMethod>;
	/** More endpoints that change an account, by path: `{ "/organization/update-member-role": "auth.role.changed" }`. */
	changes?: Record<string, AuthEventName>;
	/** Calls the log leaves to someone else, e.g. a started impersonation that has a log of its own. */
	skip?: (call: AuthCall, outcome: "ok" | "failed") => boolean;
};

/** The log entry of a better-auth call, or null when the call is not one the log keeps. */
export function authEvents(options: AuthEventsOptions = {}): (call: AuthCall) => AuthEventEntry | null {
	const changes = { ...ACCOUNT_CHANGES, ...options.changes };
	const logins = { ...LOGINS, ...options.logins };

	function eventOf(call: AuthCall): { name: AuthEventName; method?: LoginMethod } | null {
		if (call.path === SOCIAL_START) {
			const answered = call.newSession || (call.status !== undefined && call.status >= 400);
			return answered ? { name: "auth.login", method: "provider" } : null;
		}
		const method = logins[call.path];
		if (method) {
			// Signed in already: a provider callback links that login, unless it logged someone else in; a TOTP code
			// confirms the 2FA set up
			const sameUser = !call.newSession || call.newSession.userId === call.callerUserId;
			if (call.callerUserId && method === "provider" && sameUser) return { name: "auth.account.linked" };
			if (call.callerUserId && call.path === "/two-factor/verify-totp") return { name: "auth.two-factor.enabled" };
			return { name: "auth.login", method };
		}
		const name = changes[call.path];
		if (name) return { name };
		if (call.path.startsWith("/admin/") && call.path !== "/admin/stop-impersonating") return { name: "auth.admin" };
		return null;
	}

	return (call) => {
		const event = eventOf(call);
		if (!event) return null;
		const { name, method } = event;
		const failed = failedCall(call, name);
		if (options.skip?.(call, failed ? "failed" : "ok")) return null;
		const userId = call.newSession?.userId ?? call.callerUserId;
		return {
			event: name,
			outcome: failed ? "failed" : "ok",
			via: call.path,
			...(userId ? { userId } : {}),
			...(call.targetUserId ? { targetUserId: call.targetUserId } : {}),
			...(method ? { method } : {}),
			...(name === "auth.login" && !failed && method !== "second-factor" && call.newSession?.twoFactorEnabled ? { secondFactorPending: true as const } : {}),
			...(failed ? { reason: call.code ?? (call.status ? String(call.status) : "no session") } : {}),
			...(call.ip ? { ip: call.ip } : {}),
		};
	};
}

function failedCall(call: AuthCall, name: AuthEventName): boolean {
	if (call.status !== undefined && call.status >= 400) return true;
	// A login that started a session worked, wherever it then sends the browser: that address is the caller's choice
	if (name === "auth.login" && call.newSession) return false;
	// A provider callback always redirects: to the app when it worked, to `?error=` when not
	if (call.location && /[?&]error=/.test(call.location)) return true;
	// A login that answered without a session did not log in
	return name === "auth.login" && !call.newSession;
}

/**
 * The entry of a change the app makes itself, without a better-auth endpoint; `via` names the app's function.
 * `userId` is who made it (none: the app itself, e.g. an admin named by address).
 */
export function appAuthEntry(event: AuthEventName, via: string, who: { userId?: string; targetUserId?: string; role?: string }): AuthEventEntry {
	return {
		event,
		outcome: "ok",
		via,
		...(who.userId ? { userId: who.userId } : {}),
		...(who.targetUserId ? { targetUserId: who.targetUserId } : {}),
		...(who.role ? { role: who.role } : {}),
	};
}

/**
 * The client's address as the reverse proxy saw it: the last entry of X-Forwarded-For, which the proxy appends.
 * Earlier entries come from the client and can be anything. Only behind exactly one proxy you run yourself.
 */
export function clientAddress(forwardedFor: string | null | undefined): string | undefined {
	const last = forwardedFor?.split(",").pop()?.trim();
	return last || undefined;
}
