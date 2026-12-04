import { describe, expect, it } from "vitest";
import { emailProven, impersonationPolicy, isAdminEmail, linksProvingAddress, maskEmail, owesEmailVerification, parseAdminEmails, sessionPolicy, twoFactorPolicy, withRole, type TwoFactorState } from "./index.js";

const hour = 60 * 60;

describe("sessionPolicy", () => {
	const session = sessionPolicy();
	const start = new Date("2026-11-20T08:00:00Z");
	const after = (seconds: number) => new Date(start.getTime() + seconds * 1000);

	it("is a day without a request and three days at most by default", () => {
		expect(session.defaultIdleSeconds).toBe(24 * hour);
		expect(session.maxSeconds).toBe(72 * hour);
		expect(session.refreshSeconds).toBeLessThan(session.minIdleSeconds);
	});

	it("keeps a login until its longest duration, however it is used, and ends it then", () => {
		expect(session.outlived(start, after(0))).toBe(false);
		expect(session.outlived(start, after(session.maxSeconds - 1))).toBe(false);
		expect(session.outlived(start, after(session.maxSeconds))).toBe(true);
		expect(session.outlived(start.toISOString(), after(session.maxSeconds * 2))).toBe(true);
	});

	it("follows the setting in days, fractions too", () => {
		expect(session.idleSeconds("1")).toBe(24 * hour);
		expect(session.idleSeconds("2")).toBe(48 * hour);
		expect(session.idleSeconds(" 0.25 ")).toBe(6 * hour);
	});

	it("is the default without the setting or with one that is not a positive number", () => {
		for (const setting of [undefined, "", "  ", "0", "-1", "abc", "1d", "NaN", "Infinity"]) expect(session.idleSeconds(setting)).toBe(24 * hour);
	});

	it("is held between the minimum and the longest duration", () => {
		expect(session.idleSeconds("0.01")).toBe(hour);
		expect(session.idleSeconds("30")).toBe(72 * hour);
	});

	it("takes other durations, and refuses ones that contradict each other", () => {
		const long = sessionPolicy({ defaultIdleSeconds: 7 * 24 * hour, maxSeconds: 30 * 24 * hour });
		expect(long.idleSeconds(undefined)).toBe(7 * 24 * hour);
		expect(long.idleSeconds("60")).toBe(30 * 24 * hour);
		expect(() => sessionPolicy({ defaultIdleSeconds: 10 * 24 * hour })).toThrow(/must hold/);
		expect(() => sessionPolicy({ refreshSeconds: 2 * hour })).toThrow(/refreshSeconds/);
	});
});

describe("twoFactorPolicy", () => {
	const SETUP = "/auth/two-factor-setup";
	const twoFactor = twoFactorPolicy({ setupPath: SETUP });
	const passwordUser: TwoFactorState = { hasPassword: true, twoFactorEnabled: false, loginsWithoutTwoFactor: 1 };

	it("lets only the first login go without 2FA, and restricts every later one", () => {
		expect(twoFactor.required({ ...passwordUser, loginsWithoutTwoFactor: 1 })).toBe(false);
		expect(twoFactor.required({ ...passwordUser, loginsWithoutTwoFactor: 2 })).toBe(true);
		expect(twoFactor.required({ ...passwordUser, loginsWithoutTwoFactor: 7 })).toBe(true);
	});

	it("allows as many logins as it is told", () => {
		const lenient = twoFactorPolicy({ setupPath: SETUP, loginsAllowed: 3 });
		expect(lenient.required({ ...passwordUser, loginsWithoutTwoFactor: 3 })).toBe(false);
		expect(lenient.required({ ...passwordUser, loginsWithoutTwoFactor: 4 })).toBe(true);
		expect(lenient.loginsLeft(1)).toBe(2);
	});

	it("never restricts a user with 2FA, or one without a password", () => {
		expect(twoFactor.required({ ...passwordUser, twoFactorEnabled: true, loginsWithoutTwoFactor: 99 })).toBe(false);
		expect(twoFactor.required({ ...passwordUser, hasPassword: false, loginsWithoutTwoFactor: 99 })).toBe(false);
		expect(twoFactor.owes({ hasPassword: true, twoFactorEnabled: false })).toBe(true);
		expect(twoFactor.owes({ hasPassword: false, twoFactorEnabled: false })).toBe(false);
	});

	it("counts the logins left down to zero and stays there", () => {
		expect(twoFactor.loginsLeft(0)).toBe(1);
		expect(twoFactor.loginsLeft(1)).toBe(0);
		expect(twoFactor.loginsLeft(4)).toBe(0);
	});

	it("lets the setup page and what it needs of better-auth through", () => {
		expect(twoFactor.whileRequired("GET", SETUP, false)).toBe("allow");
		expect(twoFactor.whileRequired("GET", `${SETUP}/`, false)).toBe("allow");
		expect(twoFactor.whileRequired("POST", "/api/auth/two-factor/enable", false)).toBe("allow");
		expect(twoFactor.whileRequired("POST", "/api/auth/two-factor/verify-totp", false)).toBe("allow");
		expect(twoFactor.whileRequired("GET", "/api/auth/get-session", false)).toBe("allow");
		expect(twoFactor.whileRequired("POST", "/api/auth/sign-out", false)).toBe("allow");
	});

	it("sends every other page to the setup", () => {
		for (const path of ["/", "/home", "/home/settings", "/auth/login", `${SETUP}-other`]) expect(twoFactor.whileRequired("GET", path, false)).toBe("redirect");
	});

	it("never lets a remote function call through, not even one that claims to come from the setup page", () => {
		expect(twoFactor.whileRequired("GET", SETUP, true)).toBe("redirect");
		expect(twoFactor.whileRequired("POST", SETUP, true)).toBe("redirect");
		expect(twoFactor.whileRequired("POST", "/api/auth/get-session", true)).toBe("redirect");
	});

	it("only lets the setup page be read: a post to it could carry a remote form", () => {
		expect(twoFactor.whileRequired("POST", SETUP, false)).toBe("refuse");
		expect(twoFactor.whileRequired("PUT", SETUP, false)).toBe("refuse");
	});

	it("refuses API calls, form posts and the rest of better-auth", () => {
		expect(twoFactor.whileRequired("GET", "/_app/remote/abc123/getAllUsers", false)).toBe("refuse");
		expect(twoFactor.whileRequired("GET", "/api/files/1", false)).toBe("refuse");
		expect(twoFactor.whileRequired("POST", "/home", false)).toBe("refuse");
		expect(twoFactor.whileRequired("POST", "/api/auth/change-email", false)).toBe("refuse");
		expect(twoFactor.whileRequired("POST", "/api/auth/two-factor/disable", false)).toBe("refuse");
		expect(twoFactor.whileRequired("GET", "/api/auth/get-session/x", false)).toBe("refuse");
	});

	it("follows another mount point of better-auth", () => {
		const other = twoFactorPolicy({ setupPath: "/2fa", authBase: "/auth/api" });
		expect(other.whileRequired("POST", "/auth/api/sign-out", false)).toBe("allow");
		expect(other.whileRequired("POST", "/api/auth/sign-out", false)).toBe("refuse");
	});
});

describe("the email", () => {
	it("is unproven for a password with an unconfirmed address only", () => {
		const cases = [
			{ hasPassword: true, emailVerified: false },
			{ hasPassword: true, emailVerified: true },
			{ hasPassword: false, emailVerified: false },
			{ hasPassword: false, emailVerified: true },
		];
		expect(cases.map(owesEmailVerification)).toEqual([true, false, false, false]);
		expect(cases.map(emailProven)).toEqual([false, true, true, true]);
	});

	it("knows the links that prove an address: the paths and below, nothing that only starts the same, never a remote function", () => {
		const follows = linksProvingAddress(["/api/auth/verify-email", "/api/auth/reset-password", "/auth/reset-password"]);
		expect(follows("/auth/reset-password", false)).toBe(true);
		expect(follows("/api/auth/reset-password/abc", false)).toBe(true);
		expect(follows("/auth/reset-passwords", false)).toBe(false);
		expect(follows("/auth/reset-password", true)).toBe(false);
	});

	it("masks an address to its first letter and domain", () => {
		expect(maskEmail("anna@gmail.com")).toBe("a***@gmail.com");
		expect(maskEmail("anna")).toBe("***");
		expect(maskEmail("@x.ch")).toBe("***");
	});

	it("reads the admins from a setting, ignoring case and blanks", () => {
		const emails = parseAdminEmails(" Anna@Example.ch, ,bob@example.ch ");
		expect(emails).toEqual(["anna@example.ch", "bob@example.ch"]);
		expect(isAdminEmail(emails, "ANNA@example.ch ")).toBe(true);
		expect(isAdminEmail(emails, "carla@example.ch")).toBe(false);
		expect(parseAdminEmails(undefined)).toEqual([]);
	});

	it("adds a role once", () => {
		expect(withRole("user", "owner")).toBe("user,owner");
		expect(withRole("user,owner", "owner")).toBe("user,owner");
		expect(withRole(null, "admin")).toBe("admin");
	});
});

describe("what a review found", () => {
	it("a session without a readable login time has outlived", () => {
		const policy = sessionPolicy();
		expect(policy.outlived(undefined as never)).toBe(true);
		expect(policy.outlived("garbage")).toBe(true);
		expect(policy.outlived(new Date())).toBe(false);
	});

	it("the second factor is due when the count of logins is no number", () => {
		const policy = twoFactorPolicy({ setupPath: "/setup" });
		const owing = { hasPassword: true, twoFactorEnabled: false };
		expect(policy.required({ ...owing, loginsWithoutTwoFactor: undefined as never })).toBe(true);
		expect(policy.required({ ...owing, loginsWithoutTwoFactor: null as never })).toBe(true);
		expect(policy.required({ ...owing, loginsWithoutTwoFactor: 0 })).toBe(false);
		expect(policy.required({ hasPassword: false, twoFactorEnabled: false, loginsWithoutTwoFactor: null as never })).toBe(false);
		expect(policy.loginsLeft(undefined as never)).toBe(0);
	});

	it("an impersonation takes no empty path and no prefix that covers everything", () => {
		const allowed = impersonationPolicy();
		expect(allowed("")).toBe(false);
		expect(allowed(undefined)).toBe(true);
		expect(allowed("two-factor/enable")).toBe(false);
		expect(allowed("/two-factor/enable")).toBe(true);
		expect(allowed("/sign-in/email")).toBe(false);
		for (const prefix of ["", "/", "admin/", "/admin"]) expect(() => impersonationPolicy({ alsoAllowedPrefixes: [prefix] })).toThrow("an allowed prefix");
		const withOrganization = impersonationPolicy({ alsoAllowedPrefixes: ["/organization/"], refused: ["/organization/delete"] });
		expect(withOrganization("/organization/set-active")).toBe(true);
		expect(withOrganization("/organization/delete")).toBe(false);
	});

	it("admin addresses match letter for letter, A to Z aside", () => {
		const admins = parseAdminEmails(" Kurt@x.ch ,");
		expect(isAdminEmail(admins, "KURT@x.ch")).toBe(true);
		expect(isAdminEmail(admins, "\u212Aurt@x.ch")).toBe(false);
		expect(isAdminEmail(admins, undefined)).toBe(false);
		expect(isAdminEmail([], "")).toBe(false);
	});

	it("a link's path is a path, and a masked address starts with a whole character", () => {
		expect(() => linksProvingAddress([""])).toThrow("the path of a link");
		expect(maskEmail("😀x@x.ch")).toBe("😀***@x.ch");
	});
});
