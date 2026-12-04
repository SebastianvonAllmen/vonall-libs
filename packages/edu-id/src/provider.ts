import type { KeyObject } from "node:crypto";
import { exchangeCode, type Tokens } from "./token.js";

export const EDU_ID_PROVIDER_ID = "switch";

/** Where edu-ID logs in: the test instance, or the real one. */
export function eduIdBaseUrl(test = false): string {
	return test ? "https://login.test.eduid.ch" : "https://login.eduid.ch";
}

export type EduIdOptions = {
	clientId: string;
	/** The id of the key whose public half the Resource Registry holds. */
	kid: string;
	/** The algorithm of the key. Default "ES256"; "RS256" for an RSA key. */
	alg?: string;
	/** The private key (PEM, the PEM in base64, or a KeyObject), or how to read it; read at the first login, not at start. */
	privateKey: string | KeyObject | (() => string | KeyObject);
	/** Log in against the test instance (login.test.eduid.ch). */
	test?: boolean;
	providerId?: string;
	/** On top of openid, profile and email. Default: User.Read, the attributes the Resource Registry asks for. */
	scopes?: string[];
	fetch?: typeof fetch;
};

/** One entry of the `config` of better-auth's `genericOAuth`. */
export type EduIdProvider = {
	providerId: string;
	clientId: string;
	clientSecret: string;
	authorizationUrl: string;
	tokenUrl: string;
	userInfoUrl: string;
	scopes: string[];
	accountSubject: (input: { profile: Record<string, unknown> }) => string;
	getToken: (input: { code: string; redirectURI: string; codeVerifier?: string }) => Promise<Tokens>;
};

/**
 * SWITCH edu-ID for better-auth: `genericOAuth({ config: [eduIdProvider({ … })] })`. The client proves itself with a
 * signed JWT (private_key_jwt), so there is no client secret.
 */
export function eduIdProvider(options: EduIdOptions): EduIdProvider {
	const base = `${eduIdBaseUrl(options.test)}/idp/profile/oidc`;
	const tokenUrl = `${base}/token`;
	return {
		providerId: options.providerId ?? EDU_ID_PROVIDER_ID,
		clientId: options.clientId,
		// Never sent: getToken below proves the client; better-auth's types ask for a value
		clientSecret: "client_assertion_used",
		authorizationUrl: `${base}/authorize`,
		tokenUrl,
		userInfoUrl: `${base}/userinfo`,
		scopes: ["openid", "profile", "email", ...(options.scopes ?? ["https://login.eduid.ch/authz/User.Read"])],
		// Which edu-ID account a login is: `id`, else `sub`, as better-auth up to 1.6 read it, so accounts from then
		// are found again. 1.7 alone reads only `id`, which edu-ID does not send
		accountSubject: ({ profile }) => {
			const subject = profile.id ?? profile.sub;
			// Only a text or a number names an account: String() of an object is "[object Object]" for every user
			if ((typeof subject !== "string" && typeof subject !== "number") || subject === "") throw new Error("SWITCH edu-ID sent no subject");
			return String(subject);
		},
		getToken: ({ code, redirectURI, codeVerifier }) =>
			exchangeCode({
				clientId: options.clientId,
				kid: options.kid,
				alg: options.alg,
				privateKey: typeof options.privateKey === "function" ? options.privateKey() : options.privateKey,
				tokenUrl,
				code,
				redirectURI,
				codeVerifier,
				fetch: options.fetch,
			}),
	};
}
