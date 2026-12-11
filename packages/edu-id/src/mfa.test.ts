import { describe, expect, it } from "vitest";
import { EDU_ID_MFA_ACR, eduIdMfaParams, eduIdUsedMfa } from "./index.js";

const NOW = Date.UTC(2026, 11, 11, 12);
const token = (claims: Record<string, unknown>) =>
	["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");
const issued = (secondsAgo: number) => Math.floor(NOW / 1000) - secondsAgo;

describe("eduIdMfaParams", () => {
	it("asks for acr as an essential ID token claim with the REFEDS MFA profile, and nothing else", () => {
		const params = eduIdMfaParams();
		expect(Object.keys(params)).toEqual(["claims"]);
		expect(JSON.parse(params.claims)).toEqual({ id_token: { acr: { essential: true, values: ["https://refeds.org/profile/mfa"] } } });
	});
});

describe("eduIdUsedMfa", () => {
	it("is true for a fresh ID token whose acr is the MFA profile", () => {
		expect(eduIdUsedMfa(token({ acr: EDU_ID_MFA_ACR, iat: issued(5) }), { now: NOW })).toBe(true);
		expect(eduIdUsedMfa(token({ acr: ["other", EDU_ID_MFA_ACR], iat: issued(5) }), { now: NOW })).toBe(true);
	});

	it("is false without that acr", () => {
		expect(eduIdUsedMfa(token({ iat: issued(5) }), { now: NOW })).toBe(false);
		expect(eduIdUsedMfa(token({ acr: "https://refeds.org/profile/sfa", iat: issued(5) }), { now: NOW })).toBe(false);
		// The typo of the SWITCH page ("refeds.org./profile/mfa") is no MFA
		expect(eduIdUsedMfa(token({ acr: "https://refeds.org./profile/mfa", iat: issued(5) }), { now: NOW })).toBe(false);
	});

	it("is false for a token of an earlier login, or one without its time", () => {
		expect(eduIdUsedMfa(token({ acr: EDU_ID_MFA_ACR, iat: issued(601) }), { now: NOW })).toBe(false);
		expect(eduIdUsedMfa(token({ acr: EDU_ID_MFA_ACR, iat: issued(3000) }), { now: NOW, maxAgeSeconds: 3600 })).toBe(true);
		expect(eduIdUsedMfa(token({ acr: EDU_ID_MFA_ACR }), { now: NOW })).toBe(false);
	});

	it("is false for no token or one that is no JWT", () => {
		for (const bad of [null, undefined, "", "abc", "a.!!!.c", `e30.${Buffer.from("[1]").toString("base64url")}.s`]) {
			expect(eduIdUsedMfa(bad, { now: NOW })).toBe(false);
		}
	});
});
