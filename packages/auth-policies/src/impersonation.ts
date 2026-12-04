export type ImpersonationPolicyOptions = {
	/** More better-auth paths that answer during an impersonation, e.g. "/organization/set-active". */
	alsoAllowed?: string[];
	/**
	 * More path prefixes. A prefix lets through everything below it, what the plugin adds later too: "/organization/"
	 * also covers "/organization/delete". Name the paths in `alsoAllowed` unless all of it is meant, or take single
	 * ones off again with `refused`.
	 */
	alsoAllowedPrefixes?: string[];
	/** Paths taken off the defaults. */
	refused?: string[];
};

// Reading, the profile, ending the impersonation
const READING = ["/get-session", "/list-sessions", "/list-accounts", "/account-info", "/update-user", "/sign-out", "/admin/stop-impersonating", "/ok", "/error"];
// Support: the user's password, linked logins (the provider answers on a callback) and sessions
const SUPPORT = ["/change-password", "/verify-password", "/link-social", "/unlink-account", "/callback/:id", "/revoke-session", "/revoke-sessions", "/revoke-other-sessions"];
// The user's second factor. Its verify endpoints also finish a login, but only one begun with /sign-in/…, which is
// not listed
const PREFIXES = ["/two-factor/"];

/**
 * What an admin may ask of better-auth while impersonating a user. For support they may do what the user does with
 * their own login: change the password, set up or switch off 2FA, link and unlink logins, end other sessions. They
 * may not change the email, start another login, fetch the user's provider tokens or use the admin endpoints as the
 * user. Only what is listed is let through, so a new better-auth endpoint is refused until someone decides otherwise.
 *
 * Returns whether an endpoint (its path as better-auth declares it, e.g. "/change-email") answers. One without a
 * path is not reachable from a browser, only from the app's own code, which decides for itself.
 */
export function impersonationPolicy(options: ImpersonationPolicyOptions = {}): (path: string | undefined) => boolean {
	const paths = new Set([...READING, ...SUPPORT, ...(options.alsoAllowed ?? [])]);
	for (const path of options.refused ?? []) paths.delete(path);
	const prefixes = [...PREFIXES, ...(options.alsoAllowedPrefixes ?? [])];
	for (const prefix of prefixes) {
		// "" or "/" would let everything through, the admin endpoints too
		if (!/^\/[^/]+\//.test(prefix)) throw new Error(`@vonall/auth-policies: an allowed prefix looks like "/two-factor/", got "${prefix}"`);
	}
	return (path) => {
		if (path === undefined || path === null) return true;
		if (!path.startsWith("/")) return false;
		if (options.refused?.includes(path)) return false;
		return paths.has(path) || prefixes.some((prefix) => path.startsWith(prefix));
	};
}
