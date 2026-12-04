import { describe, expect, it } from "vitest";
import { assertGuard, guardAllows, guardRefusal, roleAccess, self, signedIn, splitRoles, viaOf, type Guard } from "./access";

type Permission = { templates?: ("view" | "review" | "release" | "create")[]; member?: "list"[] };

// What each role grants; a permission is granted if the role has every action it asks for
const ROLES: Record<string, Permission> = {
	reviewer: { templates: ["review"] },
	creator: { templates: ["view"] },
	maintainer: { templates: ["view", "create"] },
	admin: { member: ["list"] },
};
function grants(role: string, permission: Permission): boolean {
	const granted = ROLES[role] as Record<string, string[]> | undefined;
	return Object.entries(permission).every(([resource, actions]) => (actions as string[]).every((action) => granted?.[resource]?.includes(action)));
}

function access(roles: string[], user: { role?: string } = {}) {
	const account = { id: "u1", role: "user", ...user };
	return { ...roleAccess({ user: account, roles, isPlatformAdmin: splitRoles(account.role).includes("admin"), grants }), organizationId: "org1" };
}
type TestAccess = ReturnType<typeof access>;

describe("splitRoles", () => {
	it("splits a stored role list and drops blanks", () => {
		expect(splitRoles("user, owner,")).toEqual(["user", "owner"]);
		expect(splitRoles(null)).toEqual([]);
	});
});

describe("roleAccess", () => {
	it("grants what one of the roles grants", () => {
		const a = access(["creator", "reviewer"]);
		expect(a.can({ templates: ["review"] })).toBe(true);
		expect(a.can({ templates: ["release"] })).toBe(false);
		expect(a.canAny([{ templates: ["release"] }, { templates: ["review"] }])).toBe(true);
	});

	it("does not combine two roles into one permission", () => {
		// reviewer has review, creator has view: neither has both
		expect(access(["reviewer", "creator"]).can({ templates: ["review", "view"] })).toBe(false);
	});

	it("grants nothing without a role", () => {
		expect(access([]).can({ templates: ["view"] })).toBe(false);
	});

	it("knows platform admins by the account, not by a role held elsewhere", () => {
		expect(access(["admin"]).isPlatformAdmin).toBe(false);
		expect(access([], { role: "user,admin" }).isPlatformAdmin).toBe(true);
	});
});

describe("guardAllows", () => {
	it("lets every signed-in user pass the signedIn guard", async () => {
		expect(await guardAllows(signedIn, access([]), [undefined])).toBe(true);
	});

	it("needs one of the permissions", async () => {
		const guard: Guard<TestAccess> = { permission: [{ templates: ["create"] }, { templates: ["release"] }] };
		expect(await guardAllows(guard, access(["maintainer"]), [undefined])).toBe(true);
		expect(await guardAllows(guard, access(["reviewer"]), [undefined])).toBe(false);
	});

	it("refuses an empty list of permissions", async () => {
		expect(await guardAllows<TestAccess, void>({ permission: [] }, access(["maintainer"]), [undefined])).toBe(false);
	});

	it("refuses others than platform admins where the guard asks for one", async () => {
		const guard: Guard<TestAccess> = { platformAdmin: true };
		expect(await guardAllows(guard, access(["admin"]), [undefined])).toBe(false);
		expect(await guardAllows(guard, access([], { role: "admin" }), [undefined])).toBe(true);
	});

	it("needs the permission and the check", async () => {
		const guard: Guard<TestAccess, string> = {
			permission: { member: ["list"] },
			check: (organizationId, a) => organizationId === a.organizationId,
		};
		expect(await guardAllows(guard, access(["admin"]), ["org1"])).toBe(true);
		expect(await guardAllows(guard, access(["admin"]), ["org2"])).toBe(false);
		expect(await guardAllows(guard, access(["creator"]), ["org1"])).toBe(false);
	});

	it("refuses a batch when one input fails the check", async () => {
		const guard: Guard<TestAccess, number> = { check: async (id) => id < 3 };
		expect(await guardAllows(guard, access([]), [1, 2])).toBe(true);
		expect(await guardAllows(guard, access([]), [1, 5])).toBe(false);
	});
});

describe("self", () => {
	it("holds for the user's own id only", () => {
		expect(self("u1", access([]))).toBe(true);
		expect(self("u2", access([]))).toBe(false);
		expect(self(null, access([]))).toBe(false);
	});
});

describe("viaOf", () => {
	it("names the remote function, else the route, else the path", () => {
		expect(viaOf("/_app/remote/1a2b3c/getBoats")).toBe("getBoats");
		expect(viaOf("/boats/3", "/boats/[id]")).toBe("/boats/[id]");
		expect(viaOf("/boats/3", null)).toBe("/boats/3");
	});
});

describe("an odd guard", () => {
	const access = { user: { id: "u" }, isPlatformAdmin: false, canAny: () => false };
	const PERMS = {} as Record<string, string>;

	it("never means allowed: it throws", async () => {
		const odd: unknown[] = [{ permission: PERMS.boatEdit }, { permission: [undefined] }, { permission: null }, { permissions: ["x"] }, { check: undefined }, { check: null }, { platformAdmin: false }, { platformAdmin: undefined }, "admin", [], 1, null, undefined];
		for (const guard of odd) {
			expect(() => assertGuard(guard), JSON.stringify(guard)).toThrow("@vonall/guard");
			await expect(guardRefusal(guard as never, access, [undefined]), JSON.stringify(guard)).rejects.toThrow("@vonall/guard");
		}
	});

	it("takes every proper one", () => {
		for (const guard of [signedIn, {}, { permission: "a" }, { permission: ["a", "b"] }, { platformAdmin: true }, { check: () => true }, { permission: "a", platformAdmin: true, check: () => true }]) {
			expect(() => assertGuard(guard)).not.toThrow();
		}
	});

	it("refuses a check that was asked nothing (an empty batch)", async () => {
		expect(await guardRefusal({ check: () => true }, access, [])).toEqual({ refused: "check", check: "check" });
		expect(await guardRefusal({}, access, [])).toBeNull();
	});
});
