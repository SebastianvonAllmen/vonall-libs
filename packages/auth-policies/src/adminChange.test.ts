import { describe, expect, it } from "vitest";
import { adminLoginChange } from "./index.js";

describe("adminLoginChange", () => {
	it("is an impersonating admin changing the user's password or 2FA", () => {
		expect(adminLoginChange({ path: "/change-password", callerUserId: "u", impersonatedBy: "a" })).toEqual({ userId: "u", adminId: "a", change: "password" });
		expect(adminLoginChange({ path: "/set-password", callerUserId: "u", impersonatedBy: "a" })?.change).toBe("password");
		for (const path of ["/two-factor/disable", "/two-factor/verify-totp", "/two-factor/generate-backup-codes"]) {
			expect(adminLoginChange({ path, callerUserId: "u", impersonatedBy: "a" })?.change).toBe("two-factor");
		}
	});

	it("is an admin endpoint naming another user", () => {
		expect(adminLoginChange({ path: "/admin/set-user-password", callerUserId: "a", body: { userId: "u", newPassword: "x" } })).toEqual({ userId: "u", adminId: "a", change: "password" });
		expect(adminLoginChange({ path: "/admin/update-user", callerUserId: "a", body: { userId: "u", data: { twoFactorEnabled: false } } })?.change).toBe("two-factor");
	});

	it("is nothing else", () => {
		expect(adminLoginChange({ path: "/change-password", callerUserId: "u" })).toBeNull();
		expect(adminLoginChange({ path: "/two-factor/disable", callerUserId: "u", impersonatedBy: null })).toBeNull();
		expect(adminLoginChange({ path: "/update-user", callerUserId: "u", impersonatedBy: "a" })).toBeNull();
		expect(adminLoginChange({ path: "/change-password", impersonatedBy: "a" })).toBeNull();
		expect(adminLoginChange({ path: "/admin/update-user", callerUserId: "a", body: { userId: "u", data: { name: "N" } } })).toBeNull();
		expect(adminLoginChange({ path: "/admin/set-user-password", callerUserId: "a", body: { userId: "a" } })).toBeNull();
		expect(adminLoginChange({ path: "/admin/set-user-password", body: { userId: "u" } })).toBeNull();
		expect(adminLoginChange({ path: "/admin/set-role", callerUserId: "a", body: { userId: "u", role: "admin" } })).toBeNull();
	});
});
