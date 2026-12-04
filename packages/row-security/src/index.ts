/**
 * Row security: on whose behalf the database is queried.
 *
 * Inside `run(context, fn)` every query runs as a restricted database role with the request's settings on the
 * connection (`app.user_id`, …), and the tables' policies decide which rows it reads and writes. Outside of it
 * (start, sign-in, jobs, webhooks) and inside `runAsSystem` queries run as the app's own database login, which the
 * policies do not restrict (BYPASSRLS) but which is neither a superuser nor the owner of the tables (login.ts). A
 * handler that forgets a WHERE clause then returns nothing instead of everything.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { identifier } from "./sql.js";

export { appLoginOf, loginOfUrl, setUpDatabaseRoles, tooMightyLogin, type AppLogin, type DatabaseRolesOptions } from "./login.js";

export type RowSecurityOptions<Context> = {
	/** The database role requests run as; `roleSql` creates it. It owns nothing and may not log in. */
	role: string;
	/**
	 * What the policies learn about a request: each key becomes the setting `<namespace>.<key>` on the connection
	 * (`user_id: (c) => c.userId` is read in SQL as `app_setting('user_id')`). A list is joined with commas, null is
	 * empty. The keys are fixed here, so a connection can always be switched back.
	 */
	settings: Record<string, (context: Context) => string | string[] | null | undefined>;
	/** The prefix of the settings. Default "app". */
	namespace?: string;
	/** A table under row security, for the start-up check: it proves the migrations ran and the role may read. */
	probeTable?: string;
};

export type RowSecurity<Context> = {
	/** A `pg.Pool` whose connections act as the user of the current request; hand it to Drizzle. */
	Pool: typeof pg.Pool;
	/**
	 * Runs `fn`, and everything it starts, restricted to what the context may reach. The result is awaited inside: a
	 * query that is only built in `fn` and awaited by the caller would otherwise run unrestricted.
	 */
	run<T>(context: Context | null, fn: () => T): Promise<Awaited<T>>;
	/** Runs `fn` unrestricted although a user's request is being served: for what the app does on its own behalf. */
	runAsSystem<T>(fn: () => T): Promise<Awaited<T>>;
	/** The context of the running request, null outside one and inside `runAsSystem`. */
	current(): Context | null;
	/**
	 * Checks at start that requests can be restricted: the role exists, the app's database user may switch to it and
	 * the probe table is under row security. Returns what is missing, null if nothing is.
	 */
	missing(pool: pg.Pool): Promise<string | null>;
	/** Turns the restriction off for this process (a development database without the role). The settings are still set. */
	disable(): void;
	enforced(): boolean;
};

type Release = pg.PoolClient["release"];

export function createRowSecurity<Context>(options: RowSecurityOptions<Context>): RowSecurity<Context> {
	const role = identifier(options.role, "role");
	const namespace = identifier(options.namespace ?? "app", "namespace");
	const keys = Object.keys(options.settings).map((key) => identifier(key, "a setting"));
	const probeTable = options.probeTable === undefined ? null : identifier(options.probeTable, "probeTable");

	const requestContext = new AsyncLocalStorage<Context | null>();
	// Off when the database has no usable role (see `missing`): the policies then do not apply
	let enforced = true;

	// $1 is the role, then one parameter per setting
	const APPLY = `SELECT set_config('role', $1, false)${keys.map((key, i) => `, set_config('${namespace}.${key}', $${i + 2}, false)`).join("")}`;
	// ROLLBACK first: a connection given back inside a transaction would keep the settings of that transaction's
	// start once the next user's transaction ends (outside a transaction it only warns)
	const RESET = `ROLLBACK; RESET ROLE${keys.length > 0 ? `; SELECT ${keys.map((key) => `set_config('${namespace}.${key}', '', false)`).join(", ")}` : ""}`;

	function values(context: Context): string[] {
		return keys.map((key) => {
			const value = options.settings[key](context);
			if (!Array.isArray(value)) return value ?? "";
			// A list travels comma-separated: an entry with a comma would read as two
			const odd = value.find((entry) => entry.includes(","));
			if (odd !== undefined) throw new Error(`@vonall/row-security: the setting ${key} has an entry with a comma ("${odd}")`);
			return value.join(",");
		});
	}

	const current = () => requestContext.getStore() ?? null;

	/**
	 * A query inside a request takes a connection, switches it to the user, runs and switches it back; so does a
	 * transaction for its whole length. Nothing is kept between queries, so work a request leaves running after its
	 * response still acts as that user.
	 */
	class RowSecurityPool extends pg.Pool {
		async #connectAs(context: Context): Promise<pg.PoolClient> {
			const client = await super.connect();
			try {
				// Without the role the policies do not apply, but the settings can still be asked
				await client.query(APPLY, [enforced ? role : "none", ...values(context)]);
			} catch (error) {
				// Never hand out a connection that is not restricted
				client.release(true);
				throw error;
			}
			const release: Release = client.release.bind(client);
			client.release = (err) => {
				// A second release throws at once, as pg's own does
				client.release = () => {
					throw new Error("Release called on client which has already been released to the pool.");
				};
				if (err) return release(err);
				// A connection that cannot be switched back is closed instead of reused
				client.query(RESET).then(
					() => release(),
					(error) => release(error instanceof Error ? error : true),
				);
			};
			return client;
		}

		// Both forms: with a callback too (pg.Pool's own query() takes its connection that way) a connection inside a
		// request is the user's
		override connect(): Promise<pg.PoolClient>;
		override connect(callback: Parameters<pg.Pool["connect"]>[0]): void;
		override connect(callback?: Parameters<pg.Pool["connect"]>[0]): Promise<pg.PoolClient> | void {
			const context = current();
			if (context === null) return callback ? super.connect(callback) : super.connect();
			const connecting = this.#connectAs(context);
			if (!callback) return connecting;
			connecting.then(
				(client) => callback(undefined, client, client.release),
				(error) => callback(error, undefined, () => {}),
			);
		}

		// eslint-disable-next-line @typescript-eslint/no-explicit-any -- pg.Pool.query has a dozen overloads
		override query(...args: any[]): any {
			const context = current();
			const run = super.query as (...a: unknown[]) => unknown;
			// Outside a request as pg does it; with a callback too, which then takes its connection through connect() above
			if (context === null || typeof args.at(-1) === "function") return run.apply(this, args);
			return (async () => {
				const client = await this.#connectAs(context);
				try {
					return await (client.query as (...a: unknown[]) => Promise<unknown>).apply(client, args);
				} finally {
					client.release();
				}
			})();
		}
	}

	async function missing(pool: pg.Pool): Promise<string | null> {
		// Asked as the app itself, whatever request this runs in
		return requestContext.run(null, async () => {
			const client = await pool.connect();
			try {
				const { rows } = await client.query<{ role: boolean; policies: boolean }>(
					`SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS role,
						coalesce((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass($2)), $3) AS policies`,
					[role, probeTable ? `public.${probeTable}` : null, probeTable === null],
				);
				if (!rows[0].policies) return `the table ${probeTable} is not under row security: the migrations have not run`;
				if (!rows[0].role) {
					return `the role ${role} does not exist; a database superuser creates it with: CREATE ROLE ${role} NOLOGIN; GRANT ${role} TO <the app's database user>; then run the migrations`;
				}
				try {
					await client.query(`SET ROLE ${role}`);
					if (probeTable) await client.query(`SELECT 1 FROM ${probeTable} LIMIT 1`);
				} catch (error) {
					return `the app's database user cannot act as ${role} (${error instanceof Error ? error.message : error}); run the migrations`;
				} finally {
					await client.query("RESET ROLE");
				}
				return null;
			} finally {
				client.release();
			}
		});
	}

	return {
		Pool: RowSecurityPool,
		run: <T>(context: Context | null, fn: () => T) => requestContext.run(context, async () => await fn()) as Promise<Awaited<T>>,
		runAsSystem: <T>(fn: () => T) => requestContext.run(null, async () => await fn()) as Promise<Awaited<T>>,
		current,
		missing,
		disable: () => {
			enforced = false;
		},
		enforced: () => enforced,
	};
}
