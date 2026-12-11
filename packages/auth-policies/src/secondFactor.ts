/**
 * How a login proved a second factor: the app's own code ("totp": TOTP or a backup code), the identity provider's
 * multi-factor login ("idp-mfa", e.g. edu-ID's 2-step login), or a provider that answers for the account itself
 * ("provider", e.g. Google or GitHub when the app exempts them). null: none.
 */
export type SecondFactor = "totp" | "idp-mfa" | "provider";

export type SecondFactorPolicyOptions = {
	/** The roles that need a second factor at every login, e.g. ["owner", "admin"]. */
	privilegedRoles: string[];
	/** Providers whose logins count without a second factor: the provider answers for the account. Default none. */
	exemptProviders?: string[];
	/** The page a login without a second factor is sent to while the user holds a privileged role. */
	pagePath: string;
	/** Other pages that login reaches, read only: e.g. the 2FA setup. */
	alsoPages?: string[];
	/** Where better-auth is mounted. Default "/api/auth". */
	authBase?: string;
	/**
	 * better-auth's endpoints that login needs, below `authBase`. Default: start a provider login (for the 2-step
	 * one), set up and confirm 2FA, read the session, log out.
	 */
	authEndpoints?: string[];
	/** Path prefixes that are no pages: a request there is refused, not redirected. Default "/api/" and "/_app/". */
	notPages?: string[];
};

/** What says how a session's login was made: the better-auth call that created it. */
export type LoginEvidence = {
	/** The endpoint's path as better-auth declares it, e.g. "/callback/:id" or "/two-factor/verify-totp". */
	path: string | undefined;
	/** On a provider callback: the provider. */
	providerId?: string;
	/** On a provider callback: whether the provider says it asked for a second factor (an MFA `acr`). */
	idpMfa?: boolean;
	/** The second factor of the user's own session this one replaces (a password change, setting up 2FA). */
	replaces?: SecondFactor | null;
};

export type SecondFactorPolicy = {
	/** The second factor a new session was made with, or null. */
	ofLogin(evidence: LoginEvidence): SecondFactor | null;
	/** Whether one of the roles needs a second factor. */
	privileged(roles: string[], isPlatformAdmin?: boolean): boolean;
	/**
	 * Whether a session only reaches `pagePath` and what it needs: its user holds a privileged role (now, not at the
	 * login: a role granted later counts at the next request) and the login proved no second factor. An admin
	 * impersonating the user is not held to it: their own login was.
	 */
	required(state: { roles: string[]; isPlatformAdmin?: boolean; secondFactor: SecondFactor | null | undefined; impersonating?: boolean }): boolean;
	/** What a request of such a session gets: through, sent to `pagePath`, or refused. */
	whileRequired(method: string, pathname: string, isRemoteRequest: boolean): "allow" | "redirect" | "refuse";
};

const PROVIDER_CALLBACKS = new Set(["/callback/:id", "/oauth2/callback/:providerId"]);
const CALLBACK_PREFIXES = ["/callback/", "/oauth2/callback/"];

/**
 * A second factor for privileged roles only: everybody else logs in as before. A privileged user proves it with the
 * app's TOTP, with the identity provider's multi-factor login, or by a login through an exempt provider. Platform
 * admins count as privileged.
 */
export function secondFactorPolicy(options: SecondFactorPolicyOptions): SecondFactorPolicy {
	const {
		privilegedRoles,
		exemptProviders = [],
		pagePath,
		alsoPages = [],
		authBase = "/api/auth",
		authEndpoints = ["/sign-in/social", "/two-factor/enable", "/two-factor/verify-totp", "/get-session", "/sign-out"],
		notPages = ["/api/", "/_app/"],
	} = options;
	if (privilegedRoles.length === 0) throw new Error("@vonall/auth-policies: secondFactorPolicy needs at least one privileged role");
	const pages = [pagePath, ...alsoPages];
	const allowed = authEndpoints.map((endpoint) => `${authBase}${endpoint}`);
	// The provider's answer comes back to a callback with the cookie of the session it replaces
	const callbacks = CALLBACK_PREFIXES.map((prefix) => `${authBase}${prefix}`);
	const privileged: SecondFactorPolicy["privileged"] = (roles, isPlatformAdmin = false) =>
		isPlatformAdmin || roles.some((role) => privilegedRoles.includes(role.trim()));
	return {
		ofLogin({ path, providerId, idpMfa, replaces }) {
			if (path?.startsWith("/two-factor/verify-")) return "totp";
			if (path && PROVIDER_CALLBACKS.has(path)) {
				if (providerId && exemptProviders.includes(providerId)) return "provider";
				return idpMfa === true ? "idp-mfa" : null;
			}
			// Replacing the user's own session (a password change) keeps how that login was made
			return replaces ?? null;
		},
		privileged,
		required: ({ roles, isPlatformAdmin, secondFactor, impersonating }) =>
			!impersonating && !secondFactor && privileged(roles, isPlatformAdmin),
		whileRequired(method, pathname, isRemoteRequest) {
			// A remote function's URL is the page it was called from: the page's path would open every remote function
			if (isRemoteRequest) return "redirect";
			const path = pathname.replace(/\/+$/, "") || "/";
			const isRead = method === "GET" || method === "HEAD";
			// Pages are only read: a POST to a page can carry a remote form (`?/remote=…`)
			if (pages.includes(path) && isRead) return "allow";
			if (allowed.includes(path)) return "allow";
			if (isRead && callbacks.some((prefix) => path.startsWith(prefix))) return "allow";
			const isPage = isRead && !notPages.some((prefix) => path.startsWith(prefix));
			return isPage ? "redirect" : "refuse";
		},
	};
}
