import { beforeEach, describe, expect, it } from "vitest";
import { accessLinks, resetPasswordTokens, type AccessLinkPorts } from "./accessLink.js";

type Account = { email: string; emailVerified: boolean; logins: string[]; password?: string; twoFactor?: boolean; sessions: number; things: string[] };

let accounts: Record<string, Account>;
let tokens: Record<string, string>;
let sent: string[];

const ports: AccessLinkPorts = {
	userOfToken: async (token) => tokens[token] ?? null,
	useUpToken: async (token) => void delete tokens[token],
	account: async (id) => accounts[id] ?? null,
	confirmEmail: async (id) => void (accounts[id].emailVerified = true),
	removeLogin: async (id) => {
		const account = accounts[id];
		delete account.password;
		account.twoFactor = false;
		account.sessions = 0;
		account.logins = account.logins.filter((login) => login !== "credential");
	},
	passwordMatches: async (id, password) => accounts[id]?.password === password,
	merge: async (from, into) => {
		accounts[into].things.push(...accounts[from].things);
		delete accounts[from];
	},
	sendLink: async (id) => void sent.push(id),
};
const links = accessLinks(ports);

beforeEach(() => {
	accounts = {
		// Named by address; somebody signed up with it before the mail went out
		invited: { email: "ada@example.com", emailVerified: false, logins: ["credential"], password: "theirs?", twoFactor: true, sessions: 1, things: ["contract-1"] },
		fresh: { email: "new@example.com", emailVerified: false, logins: [], sessions: 0, things: ["contract-2"] },
		other: { email: "ada@uni.example", emailVerified: true, logins: ["edu-id"], sessions: 1, things: [] },
	};
	tokens = { t1: "invited", t2: "fresh" };
	sent = [];
});

describe("what the page of the link shows", () => {
	it("offers the setup while the access is missing", async () => {
		expect(await links.state("t1")).toEqual({ mode: "setup", userId: "invited", email: "ada@example.com", hasPassword: true });
		expect(await links.state("t2")).toMatchObject({ mode: "setup", hasPassword: false });
	});

	it("offers it again for an address proven without a login: a provider login was broken off", async () => {
		accounts.fresh.emailVerified = true;
		expect(await links.state("t2")).toMatchObject({ mode: "setup", userId: "fresh" });
	});

	it("has nothing to set up for an account that has its access", async () => {
		expect(await links.state("gone", "other")).toEqual({ mode: "done", userId: "other" });
		tokens.t3 = "other";
		expect(await links.state("t3")).toEqual({ mode: "done", userId: "other" });
	});

	it("offers a fresh link for one that ran out, with the address masked", async () => {
		expect(await links.state("gone", "invited")).toEqual({ mode: "expired", userId: "invited", emailHint: "a***@example.com" });
		expect(await links.state(null, "invited")).toMatchObject({ mode: "expired" });
	});

	it("says nothing about an account that does not exist, or without a name", async () => {
		expect(await links.state("gone", "nobody")).toEqual({ mode: "done", userId: null });
		expect(await links.state(undefined)).toEqual({ mode: "done", userId: null });
	});
});

describe("a provider login through the link", () => {
	it("proves the address and takes away the login somebody else could have chosen, sessions first", async () => {
		expect(await links.claimForProviderLogin("t1")).toBe(true);
		expect(accounts.invited).toMatchObject({ emailVerified: true, logins: [], twoFactor: false, sessions: 0 });
		expect(accounts.invited.password).toBeUndefined();
		// Still valid: the person may break off and follow the link again
		expect(tokens.t1).toBe("invited");
	});

	it("leaves a proven account's login alone", async () => {
		tokens.t3 = "other";
		expect(await links.claimForProviderLogin("t3")).toBe(true);
		expect(accounts.other).toMatchObject({ logins: ["edu-id"], sessions: 1 });
	});

	it("does nothing with a link that ran out", async () => {
		expect(await links.claimForProviderLogin("gone")).toBe(false);
		expect(accounts.invited.password).toBe("theirs?");
	});

	it("reaching the invited account itself uses the link up", async () => {
		expect(await links.finishProviderLogin("t2", "fresh")).toBe("fresh");
		expect(tokens.t2).toBeUndefined();
	});

	it("reaching another account moves the invited one into it", async () => {
		expect(await links.finishProviderLogin("t2", "other")).toBe("other");
		expect(accounts.fresh).toBeUndefined();
		expect(accounts.other.things).toEqual(["contract-2"]);
		expect(tokens.t2).toBeUndefined();
	});

	it("never moves an invited account that has a login of its own, nor uses the link up", async () => {
		expect(await links.finishProviderLogin("t1", "other")).toBeNull();
		expect(accounts.invited).toBeDefined();
		expect(tokens.t1).toBe("invited");
		expect(await links.finishProviderLogin("gone", "other")).toBeNull();
	});
});

describe("signing in through the link with one's own password", () => {
	it("proves the address only with the right password", async () => {
		expect(await links.confirmWithOwnPassword("t1", "wrong")).toBeNull();
		expect(accounts.invited.emailVerified).toBe(false);
		expect(tokens.t1).toBe("invited");

		expect(await links.confirmWithOwnPassword("t1", "theirs?")).toBe("ada@example.com");
		expect(accounts.invited.emailVerified).toBe(true);
		expect(tokens.t1).toBeUndefined();
	});

	it("refuses an account without a password and a dead link", async () => {
		expect(await links.confirmWithOwnPassword("t2", "")).toBeNull();
		expect(await links.confirmWithOwnPassword("gone", "theirs?")).toBeNull();
	});
});

describe("a fresh link", () => {
	it("is sent only while the access is still missing", async () => {
		expect(await links.resend("invited")).toBe(true);
		expect(await links.resend("other")).toBe(false);
		expect(await links.resend("nobody")).toBe(false);
		expect(sent).toEqual(["invited"]);
	});
});

describe("resetPasswordTokens", () => {
	const stored: Record<string, { value: string; expiresAt: Date }> = {
		"reset-password:good": { value: "invited", expiresAt: new Date(Date.now() + 60_000) },
		"reset-password:old": { value: "invited", expiresAt: new Date(Date.now() - 1) },
	};
	const store = resetPasswordTokens(async () => ({
		internalAdapter: {
			findVerificationValue: async (identifier) => stored[identifier],
			deleteVerificationByIdentifier: async (identifier) => void delete stored[identifier],
		},
	}));

	it("reads better-auth's token for setting a password, while it is valid", async () => {
		expect(await store.userOfToken("good")).toBe("invited");
		expect(await store.userOfToken("old")).toBeNull();
		expect(await store.userOfToken("unknown")).toBeNull();
	});

	it("uses it up", async () => {
		await store.useUpToken("good");
		expect(await store.userOfToken("good")).toBeNull();
	});
});
