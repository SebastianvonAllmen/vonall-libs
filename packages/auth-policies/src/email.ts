/** What says whether a user's address is proven */
export type EmailProof = {
	hasPassword: boolean;
	emailVerified: boolean;
};

/**
 * Whether the address is unproven: a password and an unconfirmed email. Whoever signed up with a password may have
 * typed somebody else's address; a provider login or a link mailed to the address proves it.
 */
export function owesEmailVerification(state: EmailProof): boolean {
	return state.hasPassword && !state.emailVerified;
}

/**
 * Whether the user's address is proven: confirmed (by a link to it or a provider login), or of a user without a
 * password (who gets one only through a link to the address). Ask this before an address grants anything, like the
 * admin role of `ADMIN_EMAILS`: a password sign-up with an admin's address proves nothing.
 */
export function emailProven(state: EmailProof): boolean {
	return !owesEmailVerification(state);
}

/**
 * For the paths of the links mailed to an address, which prove it (better-auth's `/api/auth/verify-email` and
 * `/api/auth/reset-password`, the pages they lead to): whether a request follows one, itself or below it, and is
 * not a remote function, which SvelteKit also runs when posted to any page (`?/remote=…`).
 */
export function linksProvingAddress(paths: string[]): (pathname: string, isRemote: boolean) => boolean {
	for (const path of paths) {
		// "" would take every path for such a link
		if (!path.startsWith("/") || path === "/") throw new Error(`@vonall/auth-policies: the path of a link looks like "/auth/reset-password", got "${path}"`);
	}
	return (pathname, isRemote) => !isRemote && paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** An address shown to whoever holds an old link: enough to recognise it, not to read it. */
export function maskEmail(email: string): string {
	const at = email.lastIndexOf("@");
	if (at <= 0) return "***";
	// The first character, not the first half of one (an emoji)
	return `${[...email][0]}***${email.slice(at)}`;
}

// Only A to Z: toLowerCase() also turns the Kelvin sign into "k", so another address would become an admin's
const lowerCase = (email: string) => email.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());

/** The addresses of a comma-separated setting (`ADMIN_EMAILS`), lower-case, without blanks. */
export function parseAdminEmails(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map(lowerCase)
		.filter((email) => email.length > 0);
}

export function isAdminEmail(adminEmails: string[], email: string | null | undefined): boolean {
	return typeof email === "string" && adminEmails.includes(lowerCase(email));
}

/** Roles as better-auth stores them (comma-separated) with the given role added once. */
export function withRole(roles: string | null | undefined, role: string): string {
	const list = (roles ?? "").split(",").map((r) => r.trim()).filter(Boolean);
	return list.includes(role) ? list.join(",") : [...list, role].join(",");
}
