// edu-ID's 2-step login (help.switch.ch/eduid/service/oidc/mfa): a client requires it by asking for the ID token's
// `acr` as an essential claim; `acr_values` alone only asks and changes nothing. The ID token says whether it was
// done: `acr` is the REFEDS MFA profile if and only if the person has a 2-step session at edu-ID. Someone without a
// second factor is asked by edu-ID to set one up first.

/** The `acr` of an edu-ID login made with its 2-step login. */
export const EDU_ID_MFA_ACR = "https://refeds.org/profile/mfa";

/**
 * The authorization parameters that make edu-ID require its 2-step login, for one login: with better-auth
 * `signIn.social({ provider: "switch", additionalParams: eduIdMfaParams() })`. Also for someone already logged in
 * without it. Do not add `acr_values` to the same request: edu-ID leaves the two together unspecified.
 */
export function eduIdMfaParams(): Record<string, string> {
	return { claims: JSON.stringify({ id_token: { acr: { essential: true, values: [EDU_ID_MFA_ACR] } } }) };
}

export type EduIdMfaOptions = {
	/** Now, in milliseconds. Default `Date.now()`. */
	now?: number;
	/** How old the ID token may be, in seconds: the one of the login being made, not one kept from earlier. Default 600. */
	maxAgeSeconds?: number;
};

/**
 * Whether an edu-ID login was made with the 2-step login: the `acr` of its ID token, issued within `maxAgeSeconds`.
 * Pass the ID token as the token endpoint returned it to the client (over TLS, to a client proven by its key, as
 * better-auth keeps it in `account.idToken`), never one that came through a browser: its signature is not checked.
 */
export function eduIdUsedMfa(idToken: string | null | undefined, options: EduIdMfaOptions = {}): boolean {
	const claims = payloadOf(idToken);
	if (!claims) return false;
	const { now = Date.now(), maxAgeSeconds = 600 } = options;
	// A token from an earlier login stays in the account when a later one brings none: it says nothing about this one
	if (typeof claims.iat !== "number" || now / 1000 - claims.iat > maxAgeSeconds) return false;
	const acr = claims.acr;
	return acr === EDU_ID_MFA_ACR || (Array.isArray(acr) && acr.includes(EDU_ID_MFA_ACR));
}

function payloadOf(jwt: string | null | undefined): Record<string, unknown> | null {
	const part = typeof jwt === "string" ? jwt.split(".")[1] : undefined;
	if (!part) return null;
	try {
		const payload: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
		return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}
