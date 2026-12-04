// Where a login goes on to: the page that sent the person to it. Pure, so pages and components may import it.

export type ReturnToOptions = {
	/** The page a login lands on when nothing else was asked for. Default "/". */
	home?: string;
	/** The login page. Default "/auth/login". */
	login?: string;
	/** The query parameter that carries the page to go on to. Default "redirectTo". */
	param?: string;
	/** Paths a login never goes on to: the auth pages and the API. Default ["/auth/", "/api/"]. */
	refuse?: string[];
};

export type ReturnTo = {
	home: string;
	login: string;
	param: string;
	/** The page to go on to, if it is one of the app's own, else home. */
	safeReturnPath(raw: string | null | undefined): string;
	/** A path with the return parameter set to the given page, unless that is home anyway. */
	withReturnTo(path: string, target: string): string;
	/** The login page, going on to the given page. */
	loginPath(target: { pathname: string; search: string }): string;
	/**
	 * The login page for a remote function called without a login (the login ran out on an open page): back to that
	 * page afterwards. Only its Referer tells which page it is, and only one of this origin is taken.
	 */
	loginPathFromReferer(referer: string | null, origin: string): string;
};

// Any origin: the path is read as a browser reads a Location header, then must stay on it
const BASE = "http://return.invalid";

export function createReturnTo(options: ReturnToOptions = {}): ReturnTo {
	const { home = "/", login = "/auth/login", param = "redirectTo", refuse = ["/auth/", "/api/"] } = options;

	// Read as a browser would: it drops tabs and line breaks and takes a backslash for a slash, so "/\t/evil.example"
	// would leave the app
	function safeReturnPath(raw: string | null | undefined): string {
		if (!raw || !raw.startsWith("/")) return home;
		let url: URL;
		try {
			url = new URL(raw, BASE);
		} catch {
			return home;
		}
		if (url.origin !== BASE) return home;
		const path = url.pathname + url.search + url.hash;
		// Resolving "/.//evil.example" leaves "//evil.example": a browser reads that as another site
		if (path.startsWith("//")) return home;
		// Compared as the router reads it: decoded ("/%61uth/login" is "/auth/login"), and "/auth" itself counts too
		let routed: string;
		try {
			routed = decodeURIComponent(url.pathname);
		} catch {
			return home;
		}
		if (routed.startsWith("//") || routed.includes("\\")) return home;
		if (refuse.some((prefix) => routed.startsWith(prefix) || `${routed}/` === prefix)) return home;
		return path;
	}

	function withReturnTo(path: string, target: string): string {
		const back = safeReturnPath(target);
		if (back === home) return path;
		return `${path}${path.includes("?") ? "&" : "?"}${param}=${encodeURIComponent(back)}`;
	}

	function loginPath(target: { pathname: string; search: string }): string {
		return withReturnTo(login, target.pathname + target.search);
	}

	function loginPathFromReferer(referer: string | null, origin: string): string {
		if (!referer) return login;
		try {
			const page = new URL(referer);
			return page.origin === origin ? loginPath(page) : login;
		} catch {
			return login;
		}
	}

	return { home, login, param, safeReturnPath, withReturnTo, loginPath, loginPathFromReferer };
}
