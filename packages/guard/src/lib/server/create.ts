/**
 * The remote functions of a Product: `query`, `command` and `form` of SvelteKit, each behind a guard.
 *
 * `createGuards({ access })` is called once; `access` tells who a request acts as. A guarded function always
 * requires a signed-in user, resolves that access once per request, checks the guard and hands the access to the
 * handler as its last argument. With the lint rule of `@vonall/eslint-config` a `.remote.ts` file exports nothing
 * else, so a remote function cannot be written without saying who may call it.
 *
 *   export const getList = guardedQuery({ permission: { lists: ["view"] } }, ID, async (id) => …);
 *   export const getSessions = guardedQuery(signedIn, async (access) => … access.user.id …);
 */
import { error, redirect, type RequestEvent } from "@sveltejs/kit";
import { command, form, getRequestEvent, query, type RemoteCommand, type RemoteForm, type RemoteFormInput, type RemoteFormInvalidField, type RemoteQueryFunction } from "$app/server";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { assertGuard, guardRefusal, type Access, type Guard, type GuardRefusal, type PermissionOf } from "#lib/access.js";
import { m } from "#lib/messages.js";
import { createReturnTo, type ReturnTo } from "#lib/returnTo.js";

type MaybePromise<T> = T | Promise<T>;
type In<Schema extends StandardSchemaV1> = StandardSchemaV1.InferInput<Schema>;
type Out<Schema extends StandardSchemaV1> = StandardSchemaV1.InferOutput<Schema>;
type FormSchema = StandardSchemaV1<RemoteFormInput, Record<string, unknown>>;

export type GuardsOptions<A> = {
	/**
	 * Who the request acts as, or null when nobody is signed in: usually read from what the Product's hooks put into
	 * `event.locals`, plus what its permissions need (a membership, roles). Called at most once per request.
	 */
	access: (event: RequestEvent) => MaybePromise<A | null>;
	/** The Product's login and home paths (`createReturnTo`); the defaults are "/auth/login" and "/". */
	returnTo?: ReturnTo;
	/**
	 * Told every time a signed-in user is refused: a remote function answering 403, a page behind a permission
	 * sending them home, a `forbidden()` of the Product's own. For the log: many refusals in a row are someone trying
	 * addresses or ids. Inside a remote function read the path from `event.request.url`, SvelteKit refuses
	 * `event.url` there.
	 */
	// Without the permission's type, so who the request acts as is inferred from `access` alone, wherever this stands;
	// a method, so a function that names its permissions' type fits
	onRefused?(event: RequestEvent, refusal: GuardRefusal): void;
};

export type GuardedQuery<A> = {
	<Output>(guard: Guard<A>, fn: (access: A) => MaybePromise<Output>): RemoteQueryFunction<void, Output>;
	<Schema extends StandardSchemaV1, Output>(
		guard: Guard<A, Out<Schema>>,
		schema: Schema,
		fn: (arg: Out<Schema>, access: A) => MaybePromise<Output>,
	): RemoteQueryFunction<In<Schema>, Output, Out<Schema>>;
	/**
	 * A batched query: calls made together are answered in one request. The guard's `check` runs for every input, and
	 * one refusal refuses the whole batch.
	 */
	batch<Schema extends StandardSchemaV1, Output>(
		guard: Guard<A, Out<Schema>>,
		schema: Schema,
		fn: (args: Out<Schema>[], access: A) => MaybePromise<(arg: Out<Schema>, idx: number) => Output>,
	): RemoteQueryFunction<In<Schema>, Output, Out<Schema>>;
};

export type GuardedCommand<A> = {
	<Output>(guard: Guard<A>, fn: (access: A) => MaybePromise<Output>): RemoteCommand<void, Output>;
	<Schema extends StandardSchemaV1, Output>(
		guard: Guard<A, Out<Schema>>,
		schema: Schema,
		fn: (arg: Out<Schema>, access: A) => MaybePromise<Output>,
	): RemoteCommand<In<Schema>, Output>;
};

export type GuardedForm<A> = {
	<Output>(guard: Guard<A>, fn: (access: A) => MaybePromise<Output>): RemoteForm<void, Output>;
	<Schema extends FormSchema, Output>(
		guard: Guard<A, Out<Schema>>,
		schema: Schema,
		fn: (data: Out<Schema>, issue: RemoteFormInvalidField<In<Schema>>, access: A) => MaybePromise<Output>,
	): RemoteForm<In<Schema>, Output>;
};

export type Guards<A> = {
	guardedQuery: GuardedQuery<A>;
	guardedCommand: GuardedCommand<A>;
	guardedForm: GuardedForm<A>;
	/**
	 * A query anyone may call, signed in or not. Only for what the public pages show; it gets no access and must not
	 * read anything about a person.
	 */
	publicQuery<Output>(fn: () => MaybePromise<Output>): RemoteQueryFunction<void, Output>;
	/** The access of the request's user, or null when nobody is signed in. */
	accessOf(event: RequestEvent): Promise<A | null>;
	/** For page loads: the access of the signed-in user, else a redirect to the login, back here after it. */
	requireAccess(event: RequestEvent): Promise<A>;
	/**
	 * For page loads behind a permission: the access of the signed-in user if they hold one of the permissions, else a
	 * redirect home (the page is not in their navigation).
	 */
	requirePermission(event: RequestEvent, ...permissions: PermissionOf<A>[]): Promise<A>;
	/**
	 * Stops the request with 403, the answer to a signed-in user who may not do this, after telling `onRefused`.
	 * Without a refusal it was a rule of the call itself.
	 */
	forbidden(refusal?: GuardRefusal<PermissionOf<A>>, message?: string): never;
};

// The implementations behind the typed overloads
type NoArgHandler<A> = (access: A) => unknown;
type ArgHandler<A> = (arg: unknown, access: A) => unknown;
type FormHandler<A> = (data: unknown, issue: unknown, access: A) => unknown;
type BatchHandler<A> = (args: unknown[], access: A) => MaybePromise<(arg: unknown, idx: number) => unknown>;

const ACCESS = Symbol("@vonall/guard access");

export function createGuards<A extends Access<PermissionOf<A>>>(options: GuardsOptions<A>): Guards<A> {
	const returnTo = options.returnTo ?? createReturnTo();
	type Cache = { [ACCESS]?: Promise<A | null> };

	// Looked up once per request, so every check of a request agrees
	function accessOf(event: RequestEvent): Promise<A | null> {
		const cache = event.locals as Cache;
		cache[ACCESS] ??= Promise.resolve(options.access(event));
		return cache[ACCESS];
	}

	function forbidden(refusal: GuardRefusal<PermissionOf<A>> = { refused: "check" }, message = m().forbidden): never {
		options.onRefused?.(getRequestEvent(), refusal);
		error(403, { message, id: crypto.randomUUID(), timestamp: new Date().toISOString() });
	}

	async function requireAccess(event: RequestEvent): Promise<A> {
		const access = await accessOf(event);
		if (!access) redirect(302, returnTo.loginPath(event.url));
		return access;
	}

	async function requirePermission(event: RequestEvent, ...permissions: PermissionOf<A>[]): Promise<A> {
		const access = await requireAccess(event);
		if (!access.canAny(permissions)) {
			options.onRefused?.(event, { refused: "permission", permissions });
			redirect(302, returnTo.home);
		}
		return access;
	}

	async function authorize(guard: Guard<A, unknown>, inputs: unknown[]): Promise<A> {
		const event = getRequestEvent();
		const access = await accessOf(event);
		// The login ran out on an open page: back to that page after logging in
		// The origin from the request: SvelteKit refuses event.url inside a query
		if (!access) redirect(302, returnTo.loginPathFromReferer(event.request.headers.get("referer"), new URL(event.request.url).origin));
		const refusal = await guardRefusal(guard, access, inputs);
		if (refusal) forbidden(refusal);
		return access;
	}

	function guardedQuery(guard: Guard<A, never>, ...rest: unknown[]): unknown {
		// At declaration: a misspelt guard stops the app at start, not at the first call
		assertGuard(guard);
		const g = guard as Guard<A, unknown>;
		if (rest.length === 1) {
			const fn = rest[0] as NoArgHandler<A>;
			return query(async () => fn(await authorize(g, [undefined])));
		}
		const [schema, fn] = rest as [StandardSchemaV1, ArgHandler<A>];
		return query(schema, async (arg) => fn(arg, await authorize(g, [arg])));
	}
	guardedQuery.batch = (guard: Guard<A, never>, schema: StandardSchemaV1, fn: unknown): unknown => {
		// At declaration: a misspelt guard stops the app at start, not at the first call
		assertGuard(guard);
		const g = guard as Guard<A, unknown>;
		const handler = fn as BatchHandler<A>;
		return query.batch(schema, async (args) => handler(args, await authorize(g, args)));
	};

	function guardedCommand(guard: Guard<A, never>, ...rest: unknown[]): unknown {
		// At declaration: a misspelt guard stops the app at start, not at the first call
		assertGuard(guard);
		const g = guard as Guard<A, unknown>;
		if (rest.length === 1) {
			const fn = rest[0] as NoArgHandler<A>;
			return command(async () => fn(await authorize(g, [undefined])));
		}
		const [schema, fn] = rest as [StandardSchemaV1, ArgHandler<A>];
		return command(schema, async (arg) => fn(arg, await authorize(g, [arg])));
	}

	function guardedForm(guard: Guard<A, never>, ...rest: unknown[]): unknown {
		// At declaration: a misspelt guard stops the app at start, not at the first call
		assertGuard(guard);
		const g = guard as Guard<A, unknown>;
		if (rest.length === 1) {
			const fn = rest[0] as NoArgHandler<A>;
			return form(async () => fn(await authorize(g, [undefined])));
		}
		const [schema, fn] = rest as [FormSchema, FormHandler<A>];
		// form() checks the schema's booleans with a conditional type that a generic schema can't resolve
		return form(schema as never, async (data: unknown, issue: unknown) => fn(data, issue, await authorize(g, [data])));
	}

	return {
		guardedQuery: guardedQuery as GuardedQuery<A>,
		guardedCommand: guardedCommand as GuardedCommand<A>,
		guardedForm: guardedForm as GuardedForm<A>,
		publicQuery: (fn) => query(fn),
		accessOf,
		requireAccess,
		requirePermission,
		forbidden,
	};
}
