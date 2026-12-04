/**
 * The app's own database login. It reads and writes rows and nothing more: a superuser, or the owner of the tables,
 * could switch row security off, drop the policies, create roles or reach the server through the database, so
 * whoever runs SQL as the app (an injection) would get all of it. The migrations run as the owner instead and set
 * the app's login up; the app checks at start what it runs as. What an injection still reaches is every row: it can
 * leave the request's role (`RESET ROLE`), as the login itself may read them all.
 */
import type pg from "pg";
import { appLoginSql, identifier, roleSql } from "./sql.js";

/** What the database says about the login a pool connects as */
export type AppLogin = {
	superuser: boolean;
	/** It owns a table of the schema, or is a member of the role that does */
	ownsTables: boolean;
	/** It may create roles (CREATEROLE), databases (CREATEDB), or replicate (REPLICATION) */
	createsRoles?: boolean;
	createsDatabases?: boolean;
	replicates?: boolean;
};

/** Asks the database what the pool's login is. Call it at start, outside a request. */
export async function appLoginOf(pool: Pick<pg.Pool, "query">, schema = "public"): Promise<AppLogin> {
	const { rows } = await pool.query<{ superuser: boolean; owns_tables: boolean; creates_roles: boolean; creates_databases: boolean; replicates: boolean }>(
		`SELECT r.rolsuper AS superuser, r.rolcreaterole AS creates_roles, r.rolcreatedb AS creates_databases, r.rolreplication AS replicates,
				EXISTS (
					SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
					WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') AND pg_has_role(session_user, c.relowner, 'MEMBER')
				) AS owns_tables
			FROM pg_roles r WHERE r.rolname = session_user`,
		[schema],
	);
	const row = rows[0];
	return {
		superuser: row?.superuser ?? false,
		ownsTables: row?.owns_tables ?? false,
		createsRoles: row?.creates_roles ?? false,
		createsDatabases: row?.creates_databases ?? false,
		replicates: row?.replicates ?? false,
	};
}

/** What makes the login too mighty for an app, null if nothing does: "is a superuser and owns the tables". */
export function tooMightyLogin(login: AppLogin): string | null {
	const reasons = [
		login.superuser && "is a superuser",
		login.ownsTables && "owns the tables",
		// A superuser may all of it anyway
		!login.superuser && login.createsRoles && "may create roles",
		!login.superuser && login.createsDatabases && "may create databases",
		!login.superuser && login.replicates && "may replicate",
	].filter((reason): reason is string => typeof reason === "string");
	return reasons.length > 0 ? reasons.join(" and ") : null;
}

/** The login and password of a postgres:// URL, decoded. */
export function loginOfUrl(url: string): { login: string; password: string } {
	const { username, password } = new URL(url);
	return { login: decodeURIComponent(username), password: decodeURIComponent(password) };
}

export type DatabaseRolesOptions = {
	/** The role requests run as (`createRowSecurity`'s `role`); left out, no such role is set up */
	role?: string;
	/**
	 * The login the app runs as, created or updated with this password: no superuser, not the owner, rights on the
	 * rows only, a member of `role`. Left out (one login for everything, a developer's machine), none is set up.
	 */
	appLogin?: { login: string; password: string };
	schema?: string;
	/** The prefix of the settings the name and password travel in. Default "app". */
	namespace?: string;
};

/**
 * Run after every migration, as the owner of the tables: creates `role` and grants it the tables, then creates or
 * updates the app's login. Safe to run again, and it brings both back on a restored database (roles are not part of
 * a dump). The owner must be a superuser when `role` is given: only one may hand out BYPASSRLS.
 *
 * Returns "same-login" without touching the login when `appLogin` is the owner itself: the app would run as the
 * owner, which `tooMightyLogin` then reports at start.
 */
export async function setUpDatabaseRoles(pool: Pick<pg.Pool, "connect">, options: DatabaseRolesOptions): Promise<"done" | "same-login"> {
	const { role, appLogin, schema = "public" } = options;
	const namespace = identifier(options.namespace ?? "app", "namespace");
	const client = await pool.connect();
	try {
		if (role) await client.query(roleSql(role, schema));
		if (!appLogin) return "done";
		if (!appLogin.login || !appLogin.password) throw new Error("The app's login needs a name and a password");
		const { rows } = await client.query<{ owner: string }>("SELECT session_user AS owner");
		if (rows[0].owner === appLogin.login) return "same-login";
		// Name and password travel as settings of the transaction, so the SQL quotes them itself (format %I, %L)
		await client.query("BEGIN");
		try {
			await client.query(`SELECT set_config('${namespace}.app_login', $1, true), set_config('${namespace}.app_password', $2, true)`, [appLogin.login, appLogin.password]);
			await client.query(appLoginSql({ role, schema, namespace }));
			await client.query("COMMIT");
		} catch (error) {
			await client.query("ROLLBACK");
			throw error;
		}
		return "done";
	} finally {
		client.release();
	}
}
