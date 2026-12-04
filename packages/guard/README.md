# @vonall/guard

Guarded remote functions for a SvelteKit app. Every `query`, `command` and `form` says who may call it, the check
runs before the handler, and the handler gets who the request acts as. A remote function without a guard cannot be
written (the lint rule below), so a forgotten check is a lint error, not a leak.


## Wiring (once per Product)

```ts
// src/lib/server/guards.ts
import { configureGuardMessages, createReturnTo, roleAccess, splitRoles } from "@vonall/guard";
import { createGuards } from "@vonall/guard/server";

configureGuardMessages({ locale: "de" });
export const returnTo = createReturnTo({ home: "/home" }); // login "/auth/login", parameter "redirectTo"

export const { guardedQuery, guardedCommand, guardedForm, publicQuery, accessOf, requireAccess, requirePermission, forbidden } =
	createGuards({
		// Who the request acts as, null when nobody is signed in. Called at most once per request.
		access: async ({ locals }) => {
			if (!locals.user) return null;
			return roleAccess({
				user: locals.user,
				roles: splitRoles(locals.user.role),
				isPlatformAdmin: splitRoles(locals.user.role).includes("admin"),
				grants: (role, permission: Permission) => roles[role]?.authorize(permission).success ?? false,
			});
		},
		returnTo,
	});
```

`access` may return any object with `user.id`, `isPlatformAdmin` and `canAny(permissions)`; add what the handlers need
(the session, an organization) and they get it typed. `roleAccess` builds one from role names: a permission is held
if one single role grants all of it.

## Remote functions

```ts
// src/lib/remote/boat.remote.ts
import { self, signedIn } from "@vonall/guard";
import { guardedCommand, guardedForm, guardedQuery } from "$lib/server/guards";

export const getBoats = guardedQuery(signedIn, (access) => boatService.of(access.user.id));
export const getBoat = guardedQuery({ permission: { boats: ["view"] } }, ID, (id) => boatService.get(id));
export const renameBoat = guardedCommand(
	{ permission: { boats: ["edit"] }, check: (input, access) => boatService.isOwner(input.id, access.user.id) },
	RenameBoat,
	(input) => boatService.rename(input),
);
export const deleteUser = guardedCommand({ platformAdmin: true }, ID, (id) => userService.delete(id));
export const saveProfile = guardedForm({ check: (data, access) => self(data.userId, access) }, Profile, (data, issue) => …);
```

A guard has three optional parts, and every part given must hold:

| Part | Holds when |
| --- | --- |
| `permission` | the user holds it; of several, one is enough |
| `platformAdmin: true` | the account is an admin of the whole app |
| `check(input, access)` | it returns true for this very call (for a batch: for every input) |

`signedIn` is the empty guard. `publicQuery` needs no login and gets no access. Schemas are any Standard Schema
(Zod, Valibot); the handler's input and the `check`'s input are the schema's output.

What a caller gets:

- not signed in: a redirect to the login, back to the page the call came from (taken from the Referer, own origin only)
- guard refuses: 403 with `{ message, id, timestamp }`; the handler does not run

## Page loads

```ts
export const load = async (event) => {
	const access = await requirePermission(event, { boats: ["view"] }); // else: redirect home
	// or: await requireAccess(event) — signed in, else redirect to the login and back here
};
```

## Return paths

`createReturnTo()` is pure and may be imported by pages and components: `safeReturnPath(raw)` gives the page to go on
to after a login, or home for anything that is not the app's own page (other sites, `//host`, backslashes, tabs and
line breaks a browser would drop, the auth pages, the API). `withReturnTo`, `loginPath` and `loginPathFromReferer`
build links with it.

## Lint rule

Until `@vonall/eslint-config` ships it, a Product keeps this in its `eslint.config.js`:

```js
{
	files: ["**/*.remote.ts"],
	rules: {
		"no-restricted-syntax": ["error", {
			selector: "ExportNamedDeclaration > VariableDeclaration > VariableDeclarator:not([init.callee.name=/^(guardedQuery|guardedCommand|guardedForm|publicQuery)$/]):not([init.callee.object.name='guardedQuery'])",
			message: "A .remote.ts file only exports guardedQuery, guardedCommand, guardedForm or publicQuery calls.",
		}],
		"no-restricted-imports": ["error", { paths: [{ name: "$app/server", importNames: ["query", "command", "form", "prerender"], message: "Use the guarded functions." }] }],
	},
}
```

## Testing

The guard logic is pure: `guardAllows(guard, access, inputs)` from `@vonall/guard` answers whether a guard lets a
call pass, without SvelteKit. Export a function's guard as a constant and test it against `roleAccess` objects.

## Entries

| Import | Holds | Runs |
| --- | --- | --- |
| `@vonall/guard` | `signedIn`, `self`, `guardAllows`, `roleAccess`, `splitRoles`, `createReturnTo`, `configureGuardMessages`, the types | anywhere |
| `@vonall/guard/server` | `createGuards` | server |
| `@vonall/guard/messages` | the strings (`en`, `de`) | anywhere |
