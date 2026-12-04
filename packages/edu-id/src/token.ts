import { createPrivateKey, randomUUID, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";

export type ClientAssertionOptions = {
	clientId: string;
	/** The key's id, as registered with its public half (JWKS). */
	kid: string;
	/** The private key: PEM, the PEM in base64, or a KeyObject. */
	privateKey: string | KeyObject;
	/** The token endpoint the assertion is for. */
	audience: string;
	alg?: string;
};

function keyOf(privateKey: string | KeyObject): KeyObject {
	if (typeof privateKey !== "string") return privateKey;
	const pem = privateKey.includes("-----BEGIN") ? privateKey : Buffer.from(privateKey, "base64").toString("utf8");
	return createPrivateKey(pem);
}

/** The signed JWT a client proves itself with at the token endpoint (private_key_jwt, RFC 7523). Valid a minute, once. */
export async function clientAssertion(options: ClientAssertionOptions): Promise<string> {
	return new SignJWT({})
		.setProtectedHeader({ alg: options.alg ?? "ES256", kid: options.kid })
		.setIssuer(options.clientId)
		.setSubject(options.clientId)
		.setAudience(options.audience)
		.setIssuedAt()
		.setExpirationTime("1m")
		.setJti(randomUUID())
		.sign(keyOf(options.privateKey));
}

export type ExchangeOptions = Omit<ClientAssertionOptions, "audience"> & {
	tokenUrl: string;
	code: string;
	redirectURI: string;
	/** PKCE */
	codeVerifier?: string;
	fetch?: typeof fetch;
};

export type Tokens = { accessToken?: string; idToken?: string; refreshToken?: string };

/** Trades the authorization code for tokens, the client proven by its key instead of a secret. */
export async function exchangeCode(options: ExchangeOptions): Promise<Tokens> {
	const body = new URLSearchParams({
		grant_type: "authorization_code",
		code: options.code,
		redirect_uri: options.redirectURI,
		client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
		client_assertion: await clientAssertion({ ...options, audience: options.tokenUrl }),
		...(options.codeVerifier ? { code_verifier: options.codeVerifier } : {}),
	});
	const response = await (options.fetch ?? fetch)(options.tokenUrl, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body,
	});
	if (!response.ok) {
		// Only the error's name (RFC 6749, e.g. "invalid_client"): the rest of the answer is not for a log
		const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
		const name = typeof answer?.error === "string" && /^[\w.-]{1,64}$/.test(answer.error) ? `: ${answer.error}` : "";
		throw new Error(`Token endpoint answered ${response.status}${name}`);
	}
	const data = (await response.json()) as Record<string, string | undefined>;
	return { accessToken: data.access_token, idToken: data.id_token, refreshToken: data.refresh_token };
}
