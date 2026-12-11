import { describe, expect, it } from "vitest";
import { secondFactorPolicy } from "./index.js";

const policy = secondFactorPolicy({
	privilegedRoles: ["owner", "admin", "maintainer", "director"],
	exemptProviders: ["google", "github"],
	pagePath: "/auth/second-factor",
	alsoPages: ["/auth/two-factor-setup"],
});

describe("secondFactorPolicy.ofLogin", () => {
	it("counts the app's code, the provider's MFA and exempt providers", () => {
		expect(policy.ofLogin({ path: "/two-factor/verify-totp" })).toBe("totp");
		expect(policy.ofLogin({ path: "/two-factor/verify-backup-code" })).toBe("totp");
		expect(policy.ofLogin({ path: "/callback/:id", providerId: "switch", idpMfa: true })).toBe("idp-mfa");
		expect(policy.ofLogin({ path: "/oauth2/callback/:providerId", providerId: "switch", idpMfa: true })).toBe("idp-mfa");
		expect(policy.ofLogin({ path: "/callback/:id", providerId: "google" })).toBe("provider");
	});

	it("counts nothing else", () => {
		expect(policy.ofLogin({ path: "/sign-in/email" })).toBeNull();
		expect(policy.ofLogin({ path: "/callback/:id", providerId: "switch" })).toBeNull();
		expect(policy.ofLogin({ path: "/callback/:id", providerId: "switch", idpMfa: false })).toBeNull();
		expect(policy.ofLogin({ path: "/verify-email" })).toBeNull();
		expect(policy.ofLogin({ path: undefined })).toBeNull();
		// A provider callback does not keep the factor of the session it replaces
		expect(policy.ofLogin({ path: "/callback/:id", providerId: "switch", replaces: "totp" })).toBeNull();
	});

	it("keeps the factor of the user's own session another replaces", () => {
		expect(policy.ofLogin({ path: "/change-password", replaces: "idp-mfa" })).toBe("idp-mfa");
		expect(policy.ofLogin({ path: "/change-password", replaces: null })).toBeNull();
	});
});

describe("secondFactorPolicy.required", () => {
	it("holds privileged roles and platform admins without a second factor", () => {
		expect(policy.required({ roles: ["user", "maintainer"], secondFactor: null })).toBe(true);
		expect(policy.required({ roles: [" owner"], secondFactor: undefined })).toBe(true);
		expect(policy.required({ roles: ["user"], isPlatformAdmin: true, secondFactor: null })).toBe(true);
	});

	it("lets through other roles, a second factor and an impersonating admin", () => {
		expect(policy.required({ roles: ["user", "reviewer", "creator"], secondFactor: null })).toBe(false);
		expect(policy.required({ roles: ["owner"], secondFactor: "totp" })).toBe(false);
		expect(policy.required({ roles: ["owner"], secondFactor: "provider" })).toBe(false);
		expect(policy.required({ roles: ["owner"], secondFactor: null, impersonating: true })).toBe(false);
	});

	it("needs a privileged role", () => {
		expect(() => secondFactorPolicy({ privilegedRoles: [], pagePath: "/x" })).toThrow();
	});
});

describe("secondFactorPolicy.whileRequired", () => {
	it("reaches its pages, read only, and what they need of better-auth", () => {
		expect(policy.whileRequired("GET", "/auth/second-factor", false)).toBe("allow");
		expect(policy.whileRequired("GET", "/auth/two-factor-setup/", false)).toBe("allow");
		expect(policy.whileRequired("POST", "/auth/second-factor", false)).toBe("refuse");
		expect(policy.whileRequired("POST", "/api/auth/sign-in/social", false)).toBe("allow");
		expect(policy.whileRequired("POST", "/api/auth/two-factor/verify-totp", false)).toBe("allow");
		expect(policy.whileRequired("GET", "/api/auth/callback/switch", false)).toBe("allow");
		expect(policy.whileRequired("GET", "/api/auth/oauth2/callback/switch", false)).toBe("allow");
	});

	it("sends pages to its page and refuses the rest", () => {
		expect(policy.whileRequired("GET", "/vereinbarungen", false)).toBe("redirect");
		expect(policy.whileRequired("GET", "/auth/second-factor", true)).toBe("redirect");
		expect(policy.whileRequired("POST", "/api/auth/admin/set-role", false)).toBe("refuse");
		expect(policy.whileRequired("POST", "/api/auth/organization/update-member-role", false)).toBe("refuse");
		expect(policy.whileRequired("POST", "/api/auth/callback/switch", false)).toBe("refuse");
		expect(policy.whileRequired("GET", "/api/contracts", false)).toBe("refuse");
	});
});
