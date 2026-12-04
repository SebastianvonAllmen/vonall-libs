import type { RequestEvent } from "@sveltejs/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { roleAccess, self, signedIn } from "#lib/access.js";
import { createReturnTo } from "#lib/returnTo.js";

// SvelteKit's remote functions, reduced to what a guard adds: each returns its handler, so a test calls it directly
const kit = vi.hoisted(() => ({ event: null as unknown }));
vi.mock("$app/server", () => {
	const handlerOf = (...args: unknown[]) => args[args.length - 1];
	return {
		query: Object.assign(handlerOf, { batch: handlerOf }),
		command: handlerOf,
		form: handlerOf,
		getRequestEvent: () => kit.event,
	};
});

const { createGuards } = await import("./create");

type Permission = "boats:view" | "boats:edit";
type User = { id: string; admin?: boolean; grants?: Permission[] };

function eventOf(user: User | null, url = "https://app.example/boats/3", referer: string | null = "https://app.example/boats/3?tab=log", page = false) {
	const headers = new Headers(referer ? { referer } : {});
	const request = { headers, url: "https://app.example/_app/remote/x/y" };
	if (page) return { locals: { user }, request, url: new URL(url) } as unknown as RequestEvent;
	// Inside a query SvelteKit refuses event.url, as this stand-in does: a remote function reads the request's own URL
	return {
		locals: { user },
		request,
		get url(): URL {
			throw new Error("event.url is not available inside a query");
		},
	} as unknown as RequestEvent;
}

const lookups = vi.fn();
const refused = vi.fn();
const guards = createGuards({
	onRefused: (event, refusal) => refused(new URL(event.request.url).pathname, refusal),
	access: (event) => {
		lookups();
		const user = (event.locals as { user: User | null }).user;
		if (!user) return null;
		return roleAccess<Permission, User>({
			user,
			roles: user.grants ?? [],
			isPlatformAdmin: user.admin === true,
			grants: (role, permission) => role === permission,
		});
	},
	returnTo: createReturnTo({ home: "/home" }),
});
const { guardedQuery, guardedCommand, guardedForm, publicQuery, requireAccess, requirePermission } = guards;

// The mocked query/command/form hand back the handler SvelteKit would run
type Call = (...args: unknown[]) => Promise<unknown>;
const call = (remote: unknown, ...args: unknown[]) => (remote as Call)(...args);
const schema = {} as never;

/** What a handler threw: SvelteKit's redirect or error. */
async function thrown(run: () => Promise<unknown>): Promise<{ status: number; location?: string; body?: { message: string; id: string } }> {
	try {
		await run();
	} catch (e) {
		return e as never;
	}
	throw new Error("nothing was thrown");
}

beforeEach(() => {
	lookups.mockClear();
	refused.mockClear();
});

describe("a guarded function", () => {
	it("hands the access to the handler of a signed-in user", async () => {
		kit.event = eventOf({ id: "u1" });
		const whoAmI = guardedQuery(signedIn, (access) => access.user.id);
		expect(await call(whoAmI)).toBe("u1");
	});

	it("hands the input and then the access", async () => {
		kit.event = eventOf({ id: "u1", grants: ["boats:view"] });
		const getBoat = guardedQuery({ permission: "boats:view" }, schema, (id: number, access) => `${id} for ${access.user.id}`);
		expect(await call(getBoat, 3)).toBe("3 for u1");
	});

	it("sends a signed-out caller to the login, back to the page the call came from", async () => {
		kit.event = eventOf(null);
		const handler = vi.fn();
		const e = await thrown(() => call(guardedQuery(signedIn, handler)));
		expect(e).toMatchObject({ status: 302, location: "/auth/login?redirectTo=%2Fboats%2F3%3Ftab%3Dlog" });
		expect(handler).not.toHaveBeenCalled();
	});

	it("takes no page of another site from the Referer", async () => {
		kit.event = eventOf(null, "https://app.example/boats/3", "https://evil.example/x");
		const e = await thrown(() => call(guardedCommand(signedIn, () => 1)));
		expect(e).toMatchObject({ status: 302, location: "/auth/login" });
	});

	it("refuses a user without the permission with 403, and does not run the handler", async () => {
		kit.event = eventOf({ id: "u1", grants: ["boats:view"] });
		const handler = vi.fn();
		const e = await thrown(() => call(guardedCommand({ permission: "boats:edit" }, schema, handler), 3));
		expect(e.status).toBe(403);
		expect(e.body?.message).toBe("You are not allowed to do this.");
		expect(e.body?.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(handler).not.toHaveBeenCalled();
	});

	it("refuses others than platform admins where the guard asks for one", async () => {
		const adminOnly = guardedCommand({ platformAdmin: true }, () => "done");
		kit.event = eventOf({ id: "u1", grants: ["boats:edit"] });
		expect((await thrown(() => call(adminOnly))).status).toBe(403);
		kit.event = eventOf({ id: "u2", admin: true });
		expect(await call(adminOnly)).toBe("done");
	});

	it("runs the check against the input", async () => {
		kit.event = eventOf({ id: "u1" });
		const renameAccount = guardedCommand({ check: (userId: string, access) => self(userId, access) }, schema, (userId: string) => userId);
		expect(await call(renameAccount, "u1")).toBe("u1");
		expect((await thrown(() => call(renameAccount, "u2"))).status).toBe(403);
	});

	it("checks a form's data and passes its issue builder through", async () => {
		kit.event = eventOf({ id: "u1" });
		const save = guardedForm({ check: (data: { owner: string }, access) => self(data.owner, access) }, schema, (data: { owner: string }, issue, access) => [data.owner, issue, access.user.id]);
		expect(await call(save, { owner: "u1" }, "issue")).toEqual(["u1", "issue", "u1"]);
		expect((await thrown(() => call(save, { owner: "u2" }, "issue"))).status).toBe(403);
	});

	it("refuses a whole batch when one input fails the check", async () => {
		kit.event = eventOf({ id: "u1" });
		const getBoats = guardedQuery.batch({ check: (id: number) => id < 3 }, schema, (ids: number[]) => (id: number) => ids.length * id);
		const answer = (await call(getBoats, [1, 2])) as (id: number) => number;
		expect(answer(2)).toBe(4);
		expect((await thrown(() => call(getBoats, [1, 5]))).status).toBe(403);
	});

	it("looks the access up once per request, however many functions it calls", async () => {
		kit.event = eventOf({ id: "u1" });
		await call(guardedQuery(signedIn, () => 1));
		await call(guardedCommand(signedIn, () => 2));
		expect(lookups).toHaveBeenCalledTimes(1);
		kit.event = eventOf({ id: "u1" });
		await call(guardedQuery(signedIn, () => 1));
		expect(lookups).toHaveBeenCalledTimes(2);
	});
});

describe("publicQuery", () => {
	it("runs without a login and without looking anyone up", async () => {
		kit.event = eventOf(null);
		expect(await call(publicQuery(() => "open"))).toBe("open");
		expect(lookups).not.toHaveBeenCalled();
	});
});

describe("page loads", () => {
	it("requireAccess sends a signed-out visitor to the login, back to this page", async () => {
		const e = await thrown(() => requireAccess(eventOf(null, "https://app.example/boats/3?tab=log", null, true)));
		expect(e).toMatchObject({ status: 302, location: "/auth/login?redirectTo=%2Fboats%2F3%3Ftab%3Dlog" });
	});

	it("requirePermission sends a user without the permission home", async () => {
		const e = await thrown(() => requirePermission(eventOf({ id: "u1", grants: ["boats:view"] }, undefined, null, true), "boats:edit"));
		expect(e).toMatchObject({ status: 302, location: "/home" });
	});

	it("requirePermission returns the access when one of the permissions is held", async () => {
		const access = await requirePermission(eventOf({ id: "u1", grants: ["boats:view"] }, undefined, null, true), "boats:edit", "boats:view");
		expect(access.user.id).toBe("u1");
	});
});

describe("onRefused", () => {
	const seesBoat = (id: number) => id === 1;

	it("is told which part of the guard refused a signed-in user: the permission, the admin role, the rule by its name", async () => {
		kit.event = eventOf({ id: "u1", grants: ["boats:view"] });
		await thrown(() => call(guardedCommand({ permission: ["boats:edit"] }, () => 1)));
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "permission", permissions: ["boats:edit"] });
		await thrown(() => call(guardedCommand({ platformAdmin: true }, () => 1)));
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "platform-admin" });
		await thrown(() => call(guardedQuery({ check: seesBoat }, schema, () => 1), 2));
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "check", check: "seesBoat" });
		expect(refused).toHaveBeenCalledTimes(3);
	});

	it("is not told about a call that is let through, nor about a signed-out caller", async () => {
		kit.event = eventOf({ id: "u1", grants: ["boats:edit"] });
		await call(guardedCommand({ permission: "boats:edit" }, () => 1));
		kit.event = eventOf(null);
		await thrown(() => call(guardedCommand(signedIn, () => 1)));
		expect(refused).not.toHaveBeenCalled();
	});

	it("is told about a page that sends a user home, and about the Product's own forbidden()", async () => {
		await thrown(() => requirePermission(eventOf({ id: "u1" }, undefined, null, true), "boats:edit"));
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "permission", permissions: ["boats:edit"] });
		kit.event = eventOf({ id: "u1" });
		expect((await thrown(async () => guards.forbidden())).status).toBe(403);
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "check" });
		const e = await thrown(async () => guards.forbidden({ refused: "check", check: "ownsBoat" }, "Not your boat."));
		expect(e.body?.message).toBe("Not your boat.");
		expect(refused).toHaveBeenLastCalledWith("/_app/remote/x/y", { refused: "check", check: "ownsBoat" });
	});
});
