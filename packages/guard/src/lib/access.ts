// Who a request acts as and who may make a call. Pure: no SvelteKit, so the browser may import it too.

type MaybePromise<T> = T | Promise<T>;

/**
 * Who a request acts as, as far as a guard needs to know. A Product's own access object carries more (its session,
 * an organization, …) and its handlers get that object; `roleAccess` builds one from role names.
 */
export type Access<Permission> = {
	user: { id: string };
	/** The account itself is an admin of the whole app, whatever roles it holds elsewhere */
	isPlatformAdmin: boolean;
	/** True if the user holds at least one of the permissions */
	canAny(permissions: Permission[]): boolean;
};

/** The permission type of an access object: what its `canAny` takes. */
export type PermissionOf<A> = A extends Access<infer Permission> ? Permission : never;

/** Who may call a remote function, on top of being signed in. Every part given must hold. */
export type Guard<A, Input = void> = {
	/** A permission the user holds; of several, one is enough */
	permission?: PermissionOf<A> | PermissionOf<A>[];
	/** Only platform admins */
	platformAdmin?: true;
	/**
	 * A rule about this very call: whether the user may act on what the input names (their own account, a row they
	 * own, …). Returning false refuses the call.
	 */
	check?: (input: Input, access: A) => MaybePromise<boolean>;
};

/** The guard of a function every signed-in user may call. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- fits every Product's access type
export const signedIn: Guard<any, unknown> = {};

/** For `check`: the call is about the user's own account. */
export const self = (userId: string | null | undefined, access: { user: { id: string } }) => userId === access.user.id;

/** Which part of a guard refused: the account's admin role, the roles' permissions, or a rule about this call */
export type Refusal = "platform-admin" | "permission" | "check";

/** What was refused, as the guard knows it: for the log, never for the user */
export type GuardRefusal<Permission = unknown> = {
	refused: Refusal;
	/** The permissions asked for, of which the user's roles grant none */
	permissions?: Permission[];
	/** The name of the rule about the call that said no, e.g. "seesContract" ("check" when written inline) */
	check?: string;
};

const GUARD_PARTS = ["permission", "platformAdmin", "check"];

/**
 * Throws unless the guard is one this package understands. A part that is there must say something: a guard whose
 * permission is `undefined` (a typo in its name), or one with a part this package does not know (`permissions`),
 * would otherwise let every signed-in user through.
 */
export function assertGuard(guard: unknown): void {
	const fail = (what: string): never => {
		throw new Error(`@vonall/guard: ${what}`);
	};
	if (typeof guard !== "object" || guard === null || Array.isArray(guard)) fail("a guard is an object such as signedIn or { permission }");
	const parts = guard as Record<string, unknown>;
	for (const part of Object.keys(parts)) {
		if (!GUARD_PARTS.includes(part)) fail(`a guard has no part "${part}" (it has permission, platformAdmin and check)`);
	}
	if ("permission" in parts) {
		const permissions = Array.isArray(parts.permission) ? parts.permission : [parts.permission];
		// An empty list is no typo and refuses everyone, as canAny says
		if (permissions.some((permission) => permission === undefined || permission === null || permission === "")) {
			fail("a guard's permission is missing: is its name misspelt?");
		}
	}
	if ("platformAdmin" in parts && parts.platformAdmin !== true) fail("a guard's platformAdmin is true or left out");
	if ("check" in parts && typeof parts.check !== "function") fail("a guard's check is a function");
}

/** Whether the guard lets the user make the call with each of the inputs (several for a batch). */
export async function guardAllows<A extends Access<PermissionOf<A>>, Input>(guard: Guard<A, Input>, access: A, inputs: Input[]): Promise<boolean> {
	return (await guardRefusal(guard, access, inputs)) === null;
}

/** What of the guard refuses the call with one of the inputs, null when it lets the user make it. */
export async function guardRefusal<A extends Access<PermissionOf<A>>, Input>(guard: Guard<A, Input>, access: A, inputs: Input[]): Promise<GuardRefusal<PermissionOf<A>> | null> {
	assertGuard(guard);
	if (guard.platformAdmin && !access.isPlatformAdmin) return { refused: "platform-admin" };
	if (guard.permission !== undefined) {
		const permissions = Array.isArray(guard.permission) ? guard.permission : [guard.permission];
		if (!access.canAny(permissions)) return { refused: "permission", permissions };
	}
	if (guard.check) {
		// A check that was asked nothing has allowed nothing
		if (inputs.length === 0) return { refused: "check", check: guard.check.name };
		for (const input of inputs) {
			if (!(await guard.check(input, access))) return { refused: "check", check: guard.check.name };
		}
	}
	return null;
}

/**
 * What a refused request called, for a log: the remote function (its path is `/_app/remote/<hash>/<name>`), else
 * the page's route, else the path.
 */
export function viaOf(pathname: string, routeId?: string | null): string {
	const remote = pathname.match(/\/remote\/[^/]+\/([^/?]+)/);
	if (remote) return remote[1];
	return routeId ?? pathname;
}

/** "user,owner" as better-auth stores the roles of an account or a membership. */
export function splitRoles(roles: string | null | undefined): string[] {
	return (roles ?? "")
		.split(",")
		.map((role) => role.trim())
		.filter((role) => role.length > 0);
}

export type RoleAccess<Permission, User extends { id: string }> = Access<Permission> & {
	user: User;
	roles: string[];
	/** True if one of the user's roles grants everything the permission asks for */
	can(permission: Permission): boolean;
};

/**
 * The access of a user who holds roles: a permission is held if one single role grants all of it (two roles are
 * never combined into one permission). `grants` asks the Product's role definitions, e.g. better-auth's
 * `role.authorize(permission).success`.
 */
export function roleAccess<Permission, User extends { id: string }>(options: {
	user: User;
	roles: string[];
	isPlatformAdmin: boolean;
	grants: (role: string, permission: Permission) => boolean;
}): RoleAccess<Permission, User> {
	const { user, roles, isPlatformAdmin, grants } = options;
	const can = (permission: Permission) => roles.some((role) => grants(role, permission));
	return { user, roles, isPlatformAdmin, can, canAny: (permissions) => permissions.some(can) };
}
