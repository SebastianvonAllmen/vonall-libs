import { describe, expect, it } from "vitest";
import { rolePolicy, roleNames } from "./roles.js";

const policy = rolePolicy({ grantable: ["admin", "editor", "viewer"] });
const both = { assign: true, revoke: true };

describe("roleNames", () => {
	it("reads a list or a comma-separated string", () => {
		expect(roleNames(" admin, editor ,,admin")).toEqual(["admin", "editor"]);
		expect(roleNames(["viewer", " viewer "])).toEqual(["viewer"]);
		expect(roleNames(null)).toEqual([]);
		expect(roleNames("")).toEqual([]);
	});
});

describe("rolePolicy", () => {
	it("gives a role the member lacks and takes one they hold", () => {
		expect(policy.toggle({ current: "viewer", role: "editor", may: both })).toEqual({ roles: ["viewer", "editor"], change: "assign" });
		expect(policy.toggle({ current: "viewer,editor", role: "viewer", may: both })).toEqual({ roles: ["editor"], change: "revoke" });
		expect(policy.toggle({ current: ["viewer"], role: "viewer", may: both })).toEqual({ roles: [], change: "revoke" });
	});

	it("asks for the permission of the direction", () => {
		expect(policy.toggle({ current: "viewer", role: "editor", may: { assign: false, revoke: true } })).toEqual({ refused: "not-allowed", change: "assign" });
		expect(policy.toggle({ current: "viewer", role: "viewer", may: { assign: true, revoke: false } })).toEqual({ refused: "not-allowed", change: "revoke" });
	});

	it("gives only a grantable role, but takes away one the app no longer knows", () => {
		expect(policy.toggle({ current: "viewer", role: "auditor", may: both })).toEqual({ refused: "not-grantable", change: "assign" });
		expect(policy.toggle({ current: "viewer,auditor", role: "auditor", may: both })).toEqual({ roles: ["viewer"], change: "revoke" });
	});

	it("never gives or takes a protected role, and leaves its holders alone", () => {
		expect(policy.toggle({ current: "viewer", role: "owner", may: both })).toEqual({ refused: "protected", change: "assign" });
		expect(policy.toggle({ current: "owner", role: "owner", may: both })).toEqual({ refused: "protected", change: "revoke" });
		expect(policy.toggle({ current: "owner,admin", role: "admin", may: both })).toEqual({ refused: "protected", change: "revoke" });
		expect(policy.toggle({ current: "owner", role: "editor", may: both })).toEqual({ refused: "protected", change: "assign" });
	});

	it("takes other protected roles, and refuses a role that is both", () => {
		const custom = rolePolicy({ grantable: ["editor"], protectedRoles: ["founder"] });
		expect(custom.toggle({ current: "", role: "founder", may: both })).toMatchObject({ refused: "protected" });
		// "owner" is protected only by default
		expect(custom.toggle({ current: "owner", role: "editor", may: both })).toEqual({ roles: ["owner", "editor"], change: "assign" });
		expect(() => rolePolicy({ grantable: ["owner"] })).toThrow(/not both: owner/);
	});

	it("says what the UI offers", () => {
		expect(policy.offered({ current: "viewer,auditor", may: both })).toEqual(["admin", "editor", "viewer", "auditor"]);
		expect(policy.offered({ current: "viewer,auditor", may: { assign: false, revoke: true } })).toEqual(["viewer", "auditor"]);
		expect(policy.offered({ current: "viewer", may: { assign: true, revoke: false } })).toEqual(["admin", "editor"]);
		expect(policy.offered({ current: "owner", may: both })).toEqual([]);
	});
});
