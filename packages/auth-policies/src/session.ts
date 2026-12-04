const DAY_SECONDS = 60 * 60 * 24;

export type SessionPolicyOptions = {
	/** A login without a request for this long has ended, when the setting is empty. Default a day. */
	defaultIdleSeconds?: number;
	/** The shortest idle time the setting can ask for. Default an hour. */
	minIdleSeconds?: number;
	/** A login ends this long after it started, used or not. Default three days. */
	maxSeconds?: number;
	/**
	 * How often a login in use is given its next idle time (better-auth's `session.updateAge`). Short, so the time
	 * counts from the last request and not from the last time it was written down. Default five minutes.
	 */
	refreshSeconds?: number;
};

export type SessionPolicy = {
	defaultIdleSeconds: number;
	minIdleSeconds: number;
	maxSeconds: number;
	refreshSeconds: number;
	/**
	 * The time without a request after which a login has ended (better-auth's `session.expiresIn`), from a setting
	 * in days. Fractions count ("0.5" is 12 hours). Not a positive number: the default. Held between the minimum and
	 * the longest duration of a login: a longer one would never be reached.
	 */
	idleSeconds(settingInDays: string | undefined): number;
	/**
	 * Whether a login has reached its longest duration. `loginAt` is when the user logged in, not when the session
	 * was created: changing the password replaces the session, not the login.
	 */
	outlived(loginAt: Date | string, now?: Date): boolean;
};

/**
 * How long a login lasts: it ends after a time without a request, and at the latest a fixed time after it started,
 * however much it is used. Then the user logs in again.
 */
export function sessionPolicy(options: SessionPolicyOptions = {}): SessionPolicy {
	const { defaultIdleSeconds = DAY_SECONDS, minIdleSeconds = 60 * 60, maxSeconds = DAY_SECONDS * 3, refreshSeconds = 60 * 5 } = options;
	if (!(minIdleSeconds <= defaultIdleSeconds && defaultIdleSeconds <= maxSeconds)) throw new Error("@vonall/auth-policies: minIdleSeconds ≤ defaultIdleSeconds ≤ maxSeconds must hold");
	if (refreshSeconds >= minIdleSeconds) throw new Error("@vonall/auth-policies: refreshSeconds must be shorter than minIdleSeconds");
	return {
		defaultIdleSeconds,
		minIdleSeconds,
		maxSeconds,
		refreshSeconds,
		idleSeconds(setting) {
			const text = (setting ?? "").trim();
			const days = Number(text);
			if (!text || !Number.isFinite(days) || days <= 0) return defaultIdleSeconds;
			return Math.min(Math.max(Math.round(days * DAY_SECONDS), minIdleSeconds), maxSeconds);
		},
		// A login without a readable time has outlived: `NaN >= …` would say it never does
		outlived: (loginAt, now = new Date()) => {
			const age = now.getTime() - new Date(loginAt).getTime();
			return Number.isNaN(age) || age >= maxSeconds * 1000;
		},
	};
}
