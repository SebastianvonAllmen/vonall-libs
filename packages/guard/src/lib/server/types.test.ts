import { describe, expectTypeOf, it, vi } from "vitest";
import type { RemoteCommand, RemoteForm, RemoteQueryFunction } from "$app/server";
import { z } from "zod";
import { roleAccess, signedIn } from "#lib/access.js";

vi.mock("$app/server", () => {
	const handlerOf = (...args: unknown[]) => args[args.length - 1];
	return { query: Object.assign(handlerOf, { batch: handlerOf }), command: handlerOf, form: handlerOf, getRequestEvent: () => null };
});

const { createGuards } = await import("./create");

type Permission = { boats?: ("view" | "edit")[] };
const { guardedQuery, guardedCommand, guardedForm } = createGuards({
	access: () => ({ ...roleAccess<Permission, { id: string; name: string }>({ user: { id: "u1", name: "Ada" }, roles: [], isPlatformAdmin: false, grants: () => false }), harbour: "Thun" }),
});

// What a .remote.ts file of a Product would write: the types must come out of the schema and the Product's access
describe("the types of a guarded function", () => {
	it("infers the input from the schema and the access from createGuards", () => {
		const getBoat = guardedQuery({ permission: { boats: ["view"] } }, z.number(), (id, access) => {
			expectTypeOf(id).toEqualTypeOf<number>();
			expectTypeOf(access.harbour).toEqualTypeOf<string>();
			expectTypeOf(access.user.name).toEqualTypeOf<string>();
			return { id };
		});
		expectTypeOf(getBoat).toEqualTypeOf<RemoteQueryFunction<number, { id: number }, number>>();
	});

	it("types the check's input by the schema's output", () => {
		const rename = guardedCommand({ check: (input, access) => input.owner === access.user.id }, z.object({ owner: z.string(), name: z.string().trim() }), (input) => input.name);
		expectTypeOf(rename).toEqualTypeOf<RemoteCommand<{ owner: string; name: string }, string>>();
	});

	it("takes a function without input, and a batch", () => {
		expectTypeOf(guardedQuery(signedIn, (access) => access.user.id)).toEqualTypeOf<RemoteQueryFunction<void, string>>();
		const names = guardedQuery.batch(signedIn, z.string(), (ids) => (id) => ids.indexOf(id));
		expectTypeOf(names).toEqualTypeOf<RemoteQueryFunction<string, number, string>>();
	});

	it("types a form by its schema", () => {
		const save = guardedForm(signedIn, z.object({ name: z.string() }), (data, issue) => {
			expectTypeOf(data).toEqualTypeOf<{ name: string }>();
			return issue.name("taken") ? 1 : 0;
		});
		expectTypeOf(save).toEqualTypeOf<RemoteForm<{ name: string }, 0 | 1>>();
	});

	it("refuses a permission the Product does not know", () => {
		// @ts-expect-error -- "sail" is no action of boats
		guardedQuery({ permission: { boats: ["sail"] } }, () => 1);
	});
});
