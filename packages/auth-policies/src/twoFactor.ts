export type TwoFactorState = {
	hasPassword: boolean;
	twoFactorEnabled: boolean;
	/** Logins without 2FA so far, the current one included */
	loginsWithoutTwoFactor: number;
};

export type TwoFactorPolicyOptions = {
	/** The page a restricted login is sent to, and the only one it reaches. */
	setupPath: string;
	/** How many logins without 2FA a user with a password gets; the next one is restricted to the setup. Default 1. */
	loginsAllowed?: number;
	/** Where better-auth is mounted. Default "/api/auth". */
	authBase?: string;
	/**
	 * better-auth's endpoints a restricted login needs, below `authBase`. Default: set up 2FA, read the session,
	 * log out.
	 */
	authEndpoints?: string[];
	/** Path prefixes that are no pages: a request there is refused, not redirected. Default "/api/" and "/_app/". */
	notPages?: string[];
};

export type TwoFactorPolicy = {
	setupPath: string;
	loginsAllowed: number;
	/** Whether 2FA is this user's duty at all: they have a password and no second factor yet. */
	owes(state: Pick<TwoFactorState, "hasPassword" | "twoFactorEnabled">): boolean;
	/** Whether a login with this state only reaches the 2FA setup. */
	required(state: TwoFactorState): boolean;
	/** How many more logins without 2FA the user gets after the current one; 0: the next one is restricted. */
	loginsLeft(loginsWithoutTwoFactor: number): number;
	/**
	 * What a request of a restricted login gets: through, sent to the setup page, or refused. A remote function call
	 * is never let through: its URL is the page it was called from, as the browser says, so the setup page's path
	 * would open every remote function. SvelteKit hands the redirect to the calling page, which then opens the setup.
	 */
	whileRequired(method: string, pathname: string, isRemoteRequest: boolean): "allow" | "redirect" | "refuse";
};

/**
 * 2FA as a duty for every user with a password: the first logins go without it, the next one only reaches the 2FA
 * setup. Users who only log in through a provider are not asked: the provider answers for their second factor.
 */
export function twoFactorPolicy(options: TwoFactorPolicyOptions): TwoFactorPolicy {
	const {
		setupPath,
		loginsAllowed = 1,
		authBase = "/api/auth",
		authEndpoints = ["/two-factor/enable", "/two-factor/verify-totp", "/get-session", "/sign-out"],
		notPages = ["/api/", "/_app/"],
	} = options;
	const allowed = authEndpoints.map((endpoint) => `${authBase}${endpoint}`);
	const owes: TwoFactorPolicy["owes"] = (state) => state.hasPassword && !state.twoFactorEnabled;
	return {
		setupPath,
		loginsAllowed,
		owes,
		// A count that is no number (a column left empty) counts as used up: the second factor is then due
		required: (state) => owes(state) && !(Number(state.loginsWithoutTwoFactor ?? NaN) <= loginsAllowed),
		loginsLeft: (loginsWithoutTwoFactor) => Math.max(0, loginsAllowed - Number(loginsWithoutTwoFactor ?? NaN)) || 0,
		whileRequired(method, pathname, isRemoteRequest) {
			if (isRemoteRequest) return "redirect";
			const path = pathname.replace(/\/+$/, "") || "/";
			const isRead = method === "GET" || method === "HEAD";
			// The setup page is only read: a POST to a page can carry a remote form (`?/remote=…`)
			if (path === setupPath && isRead) return "allow";
			if (allowed.includes(path)) return "allow";
			// A page the browser navigates to is sent to the setup; API calls and form posts are refused, they have
			// nobody to redirect
			const isPage = isRead && !notPages.some((prefix) => path.startsWith(prefix));
			return isPage ? "redirect" : "refuse";
		},
	};
}
