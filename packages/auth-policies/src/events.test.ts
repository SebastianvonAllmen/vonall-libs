import { describe, expect, it } from "vitest";
import { appAuthEntry, authEvents, clientAddress, impersonationPolicy } from "./index.js";

describe("authEvents", () => {
	const entryOf = authEvents();

	it("logs a password login with the user, how and from where", () => {
		expect(entryOf({ path: "/sign-in/email", newSession: { userId: "u1", twoFactorEnabled: false }, ip: "203.0.113.5" })).toEqual({
			event: "auth.login",
			outcome: "ok",
			via: "/sign-in/email",
			userId: "u1",
			method: "password",
			ip: "203.0.113.5",
		});
	});

	it("marks a right password whose second factor is still asked for", () => {
		expect(entryOf({ path: "/sign-in/email", newSession: { userId: "u1", twoFactorEnabled: true } })).toMatchObject({ outcome: "ok", secondFactorPending: true });
		expect(entryOf({ path: "/two-factor/verify-totp", newSession: { userId: "u1", twoFactorEnabled: true } })).not.toHaveProperty("secondFactorPending");
	});

	it("logs a wrong password with better-auth's reason and no user", () => {
		expect(entryOf({ path: "/sign-in/email", status: 401, code: "INVALID_EMAIL_OR_PASSWORD" })).toEqual({
			event: "auth.login",
			outcome: "failed",
			via: "/sign-in/email",
			method: "password",
			reason: "INVALID_EMAIL_OR_PASSWORD",
		});
	});

	it("takes a login that answered without a session, and a provider redirect to ?error=, as failed", () => {
		expect(entryOf({ path: "/sign-in/email" })).toMatchObject({ outcome: "failed", reason: "no session" });
		expect(entryOf({ path: "/callback/:id", status: 302, location: "https://app.example/auth/login?error=access_denied" })).toMatchObject({ event: "auth.login", method: "provider", outcome: "failed", reason: "302" });
		expect(entryOf({ path: "/oauth2/callback/:providerId", status: 302, location: "https://app.example/", newSession: { userId: "u1", twoFactorEnabled: false } })).toMatchObject({ outcome: "ok", userId: "u1" });
	});

	it("reads a signed-in user's provider callback as a linked login, their TOTP code as 2FA enabled", () => {
		expect(entryOf({ path: "/callback/:id", callerUserId: "u1", status: 302, location: "https://app.example/settings" })).toMatchObject({ event: "auth.account.linked", outcome: "ok", userId: "u1" });
		expect(entryOf({ path: "/two-factor/verify-totp", callerUserId: "u1" })).toMatchObject({ event: "auth.two-factor.enabled", outcome: "ok" });
	});

	it("logs changes to an account, and admin calls with whom they are about", () => {
		expect(entryOf({ path: "/change-password", callerUserId: "u1" })).toMatchObject({ event: "auth.password.changed", outcome: "ok", userId: "u1" });
		expect(entryOf({ path: "/revoke-other-sessions", callerUserId: "u1", status: 403, code: "FORBIDDEN" })).toMatchObject({ event: "auth.sessions.revoked", outcome: "failed", reason: "FORBIDDEN" });
		expect(entryOf({ path: "/admin/set-role", callerUserId: "admin", targetUserId: "u2" })).toMatchObject({ event: "auth.admin", userId: "admin", targetUserId: "u2" });
	});

	it("keeps no entry for what is no login and no change", () => {
		expect(entryOf({ path: "/get-session", callerUserId: "u1" })).toBeNull();
		expect(entryOf({ path: "/admin/stop-impersonating", callerUserId: "u1" })).toBeNull();
		expect(entryOf({ path: "/organization/update-member-role", callerUserId: "u1" })).toBeNull();
	});

	it("takes the Product's own endpoints, and leaves out what it is told to", () => {
		const own = authEvents({
			changes: { "/organization/update-member-role": "auth.role.changed" },
			skip: (call, outcome) => call.path === "/admin/impersonate-user" && outcome === "ok",
		});
		expect(own({ path: "/organization/update-member-role", callerUserId: "u1" })).toMatchObject({ event: "auth.role.changed" });
		expect(own({ path: "/admin/impersonate-user", callerUserId: "admin" })).toBeNull();
		expect(own({ path: "/admin/impersonate-user", callerUserId: "u1", status: 403 })).toMatchObject({ event: "auth.admin", outcome: "failed" });
	});

	it("writes the app's own changes, and reads the client's address off the proxy's header", () => {
		expect(appAuthEntry("auth.role.changed", "promoteAdmins", { targetUserId: "u1", role: "admin" })).toEqual({ event: "auth.role.changed", outcome: "ok", via: "promoteAdmins", targetUserId: "u1", role: "admin" });
		expect(clientAddress("198.51.100.1, 203.0.113.5")).toBe("203.0.113.5");
		expect(clientAddress(" ")).toBeUndefined();
		expect(clientAddress(null)).toBeUndefined();
	});
});

describe("impersonationPolicy", () => {
	const allowed = impersonationPolicy();

	it("lets the admin see the session, save the profile, do support and end the impersonation", () => {
		for (const path of ["/get-session", "/update-user", "/sign-out", "/admin/stop-impersonating", "/change-password", "/two-factor/enable", "/link-social", "/callback/:id", "/unlink-account"]) expect(allowed(path), path).toBe(true);
		expect(allowed(undefined)).toBe(true);
	});

	it("refuses the email, another login, the user's provider tokens, the admin endpoints and what it does not know", () => {
		for (const path of ["/change-email", "/delete-user", "/sign-in/email", "/get-access-token", "/admin/impersonate-user", "/admin/set-role", "/some-new-endpoint", "/organization/set-active"]) expect(allowed(path), path).toBe(false);
	});

	it("takes the Product's additions and removals", () => {
		const own = impersonationPolicy({ alsoAllowedPrefixes: ["/organization/"], alsoAllowed: ["/passkey/list"], refused: ["/change-password", "/two-factor/disable"] });
		expect(own("/organization/set-active")).toBe(true);
		expect(own("/organization")).toBe(false);
		expect(own("/passkey/list")).toBe(true);
		expect(own("/change-password")).toBe(false);
		expect(own("/two-factor/disable")).toBe(false);
		expect(own("/two-factor/enable")).toBe(true);
	});
});

describe("what a review found", () => {
	const entryOf = authEvents();

	it("a login that started a session worked, whatever its redirect says", () => {
		const entry = entryOf({ path: "/callback/:id", newSession: { userId: "u1", twoFactorEnabled: false }, status: 302, location: "/dashboard?error=x" });
		expect(entry).toMatchObject({ event: "auth.login", outcome: "ok" });
		expect(entryOf({ path: "/callback/:id", status: 302, location: "/auth/login?error=denied" })).toMatchObject({ event: "auth.login", outcome: "failed" });
	});

	it("a callback that logs someone else in is a login, not a link", () => {
		expect(entryOf({ path: "/callback/:id", callerUserId: "a", newSession: { userId: "b", twoFactorEnabled: false } })).toMatchObject({ event: "auth.login", userId: "b" });
		expect(entryOf({ path: "/callback/:id", callerUserId: "a" })).toMatchObject({ event: "auth.account.linked", userId: "a" });
	});

	it("keeps a login by id token, a code by mail, a deleted account and a plugin's login", () => {
		expect(entryOf({ path: "/sign-in/social", newSession: { userId: "u1", twoFactorEnabled: false } })).toMatchObject({ event: "auth.login", method: "provider", outcome: "ok" });
		expect(entryOf({ path: "/sign-in/social", status: 401 })).toMatchObject({ event: "auth.login", outcome: "failed" });
		// Only on the way to the provider: the callback is the login
		expect(entryOf({ path: "/sign-in/social" })).toBeNull();
		expect(entryOf({ path: "/two-factor/verify-otp", newSession: { userId: "u1", twoFactorEnabled: true } })).toMatchObject({ event: "auth.login", method: "second-factor" });
		expect(entryOf({ path: "/delete-user", callerUserId: "u1" })).toMatchObject({ event: "auth.account.deleted", userId: "u1" });
		expect(authEvents({ logins: { "/magic-link/verify": "provider" } })({ path: "/magic-link/verify", newSession: { userId: "u1", twoFactorEnabled: false } })).toMatchObject({ event: "auth.login" });
	});
});
