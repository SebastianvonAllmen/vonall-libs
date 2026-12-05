# @vonall/guard

Guarded remote functions for a SvelteKit app. Every `query`, `command` and `form` says who may call it, the check
runs before the handler, and the handler gets who the request acts as. A remote function without a guard cannot be
written (the lint rule below), so a forgotten check is a lint error, not a leak.

## Wiring (once per Product)

```ts
// src/lib/server/guards.ts
import { configureGuardMessages, createReturnTo, roleAccess, splitRoles } from "@vonall/guard";
import { createGuards } from "@vonall/guard/server";

configureGuardMessages({ locale: "de-CH" });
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
// A command takes a File as it is (SvelteKit sends it along): no form needed for an upload
export const uploadScan = guardedCommand(signedIn, z.object({ file: z.file().mime("application/pdf").max(25_000_000) }), ({ file }, access) => scanService.store(file, access.user.id));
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

A guard that says nothing clear is refused when the function is declared, so the app does not start: a part that is
there but `undefined` (`{ permission: PERMISSIONS.boatEdti }`), a part the guard does not have (`permissions`), or
something that is no object. Otherwise such a guard would mean "every signed-in user".

SvelteKit checks the input against the schema before the guard runs, also for a caller the guard then refuses. So
keep a schema to shape and format: a refinement that reads the database answers anyone who can reach the app.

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

## Logging refusals

```ts
createGuards({
	access,
	onRefused: (event, refusal) =>
		logger.warn("Access denied", {
			userId: event.locals.user?.id,
			via: viaOf(new URL(event.request.url).pathname, event.route.id), // the remote function, or the page's route
			...refusal, // { refused: "permission" | "platform-admin" | "check", permissions?, check? }
		}),
});
```

Told every time a signed-in user is refused: a guarded function answering 403, `requirePermission` sending them
home, the Product's own `forbidden(refusal?, message?)`. A named `check` function is reported by its name. Never
log the input of the call.

## Return paths

`createReturnTo()` is pure and may be imported by pages and components: `safeReturnPath(raw)` gives the page to go on
to after a login, or home for anything that is not the app's own page (other sites, `//host`, backslashes, tabs and
line breaks a browser would drop, the auth pages, the API). `withReturnTo`, `loginPath` and `loginPathFromReferer`
build links with it.

## Lint rule

`@vonall/eslint-config` keeps `.remote.ts` files to these functions:

```js
import { architecture } from "@vonall/eslint-config";

export default ts.config(/* … */ ...architecture());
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
