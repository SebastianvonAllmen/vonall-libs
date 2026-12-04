import { generateKeyPairSync } from "node:crypto";
import { genericOAuth } from "better-auth/plugins";
import { decodeProtectedHeader, jwtVerify } from "jose";
import { describe, expect, it, vi } from "vitest";
import { clientAssertion, eduIdBaseUrl, eduIdProvider, exchangeCode, uniqueIdFromClaims } from "./index.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const TOKEN_URL = "https://login.test.eduid.ch/idp/profile/oidc/token";

describe("clientAssertion", () => {
	it("signs a one-minute JWT for the token endpoint, issued by and about the client", async () => {
		const jwt = await clientAssertion({ clientId: "my-client", kid: "key-1", privateKey: pem, audience: TOKEN_URL });
		expect(decodeProtectedHeader(jwt)).toEqual({ alg: "ES256", kid: "key-1" });
		const { payload } = await jwtVerify(jwt, publicKey, { issuer: "my-client", subject: "my-client", audience: TOKEN_URL });
		expect(payload.exp! - payload.iat!).toBe(60);
		expect(payload.jti).toBeTruthy();
	});

	it("takes the key as PEM, as base64 of the PEM and as a KeyObject, each assertion with its own id", async () => {
		const ids = new Set<unknown>();
		for (const key of [pem, Buffer.from(pem).toString("base64"), privateKey]) {
			const jwt = await clientAssertion({ clientId: "c", kid: "k", privateKey: key, audience: TOKEN_URL });
			ids.add((await jwtVerify(jwt, publicKey)).payload.jti);
		}
		expect(ids.size).toBe(3);
	});
});

describe("exchangeCode", () => {
	const answer = (body: unknown, status = 200) => vi.fn<typeof globalThis.fetch>(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

	it("posts the code with the assertion and PKCE, without a client secret", async () => {
		const fetch = answer({ access_token: "a", id_token: "i", refresh_token: "r" });
		const tokens = await exchangeCode({ clientId: "c", kid: "k", privateKey: pem, tokenUrl: TOKEN_URL, code: "the-code", redirectURI: "https://app.example/cb", codeVerifier: "v", fetch });
		expect(tokens).toEqual({ accessToken: "a", idToken: "i", refreshToken: "r" });
		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe(TOKEN_URL);
		const sent = init!.body as URLSearchParams;
		expect(Object.fromEntries(sent)).toMatchObject({ grant_type: "authorization_code", code: "the-code", redirect_uri: "https://app.example/cb", code_verifier: "v", client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer" });
		expect(sent.has("client_secret")).toBe(false);
		await jwtVerify(sent.get("client_assertion")!, publicKey, { audience: TOKEN_URL });
	});

	it("leaves PKCE out when there is none, and throws what the endpoint answered", async () => {
		const fetch = answer({ access_token: "a" });
		await exchangeCode({ clientId: "c", kid: "k", privateKey: pem, tokenUrl: TOKEN_URL, code: "x", redirectURI: "https://app.example/cb", fetch });
		expect((fetch.mock.calls[0][1]!.body as URLSearchParams).has("code_verifier")).toBe(false);
		await expect(exchangeCode({ clientId: "c", kid: "k", privateKey: pem, tokenUrl: TOKEN_URL, code: "x", redirectURI: "https://app.example/cb", fetch: answer({ error: "invalid_client", error_description: "the assertion eyJ… was refused" }, 401) })).rejects.toThrow(/401: invalid_client$/);
		// What is no error name stays out of the message
		await expect(exchangeCode({ clientId: "c", kid: "k", privateKey: pem, tokenUrl: TOKEN_URL, code: "x", redirectURI: "https://app.example/cb", fetch: answer("<html>secret</html>", 500) })).rejects.toThrow(/answered 500$/);
	});
});

describe("eduIdProvider", () => {
	it("points at the real instance, or the test one", () => {
		expect(eduIdBaseUrl()).toBe("https://login.eduid.ch");
		const real = eduIdProvider({ clientId: "c", kid: "k", privateKey: pem });
		expect(real).toMatchObject({ providerId: "switch", authorizationUrl: "https://login.eduid.ch/idp/profile/oidc/authorize", userInfoUrl: "https://login.eduid.ch/idp/profile/oidc/userinfo" });
		expect(real.scopes).toEqual(["openid", "profile", "email", "https://login.eduid.ch/authz/User.Read"]);
		expect(eduIdProvider({ clientId: "c", kid: "k", privateKey: pem, test: true, scopes: [] })).toMatchObject({ tokenUrl: TOKEN_URL, scopes: ["openid", "profile", "email"] });
	});

	it("finds the account by id, else sub, and refuses a login without either", () => {
		const { accountSubject } = eduIdProvider({ clientId: "c", kid: "k", privateKey: pem });
		expect(accountSubject({ profile: { id: "1", sub: "2" } })).toBe("1");
		expect(accountSubject({ profile: { sub: "2" } })).toBe("2");
		expect(() => accountSubject({ profile: { sub: "" } })).toThrow("no subject");
		expect(() => accountSubject({ profile: { sub: { a: 1 } } })).toThrow("no subject");
	});

	it("reads the key only at a login, and proves the client to its own token endpoint", async () => {
		const readKey = vi.fn(() => pem);
		const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({ access_token: "a" })));
		const provider = eduIdProvider({ clientId: "c", kid: "k", privateKey: readKey, test: true, fetch });
		expect(readKey).not.toHaveBeenCalled();
		expect(await provider.getToken({ code: "x", redirectURI: "https://app.example/cb" })).toMatchObject({ accessToken: "a" });
		expect(readKey).toHaveBeenCalledOnce();
		expect(fetch.mock.calls[0][0]).toBe(TOKEN_URL);
	});

	it("fits better-auth's genericOAuth", () => {
		expect(genericOAuth({ config: [eduIdProvider({ clientId: "c", kid: "k", privateKey: pem })] }).id).toBe("generic-oauth");
	});
});

describe("uniqueIdFromClaims", () => {
	it("finds the organisation's ID among the linked ones, single or a list, whatever the case", () => {
		expect(uniqueIdFromClaims({ swissEduIDLinkedAffiliationUniqueID: ["1@unibe.ch", " 13696309@BFH.ch "], swissEduPersonUniqueID: "9@eduid.ch" }, "bfh.ch")).toBe("13696309@BFH.ch");
		expect(uniqueIdFromClaims({ swissEduPersonUniqueID: "9@eduid.ch" }, "eduid.ch")).toBe("9@eduid.ch");
		expect(uniqueIdFromClaims({ eduPersonUniqueID: "7@bfh.ch" }, " BFH.ch")).toBe("7@bfh.ch");
	});

	it("is null without one, and does not take a longer domain for the scope", () => {
		expect(uniqueIdFromClaims({ swissEduPersonUniqueID: "9@eduid.ch", email: "a@bfh.ch" }, "bfh.ch")).toBeNull();
		expect(uniqueIdFromClaims({ swissEduPersonUniqueID: "9@notbfh.ch" }, "bfh.ch")).toBeNull();
		expect(uniqueIdFromClaims({ swissEduIDLinkedAffiliationUniqueID: [3, null] }, "bfh.ch")).toBeNull();
	});
});
