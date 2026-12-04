// The SQL side of row security: what a Product's migration creates once, and what runs after every migration.

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/** Refuses a name that could not be written into SQL as is: the names here are the Product's own, never input. */
export function identifier(name: string, what: string): string {
	if (!IDENTIFIER.test(name)) throw new Error(`@vonall/row-security: ${what} must be a lower-case SQL identifier, got "${name}"`);
	return name;
}

export type HelperSqlOptions = {
	/** The prefix of the settings and the functions. Default "app": `app.user_id`, `app_setting()`, `app_protect()`. */
	namespace?: string;
};

/**
 * The functions the policies are written with, for a migration (statements separated by drizzle's breakpoint):
 *
 * - `app_setting(name)`: a setting of the request (`app.<name>`), NULL outside a request or when empty
 * - `app_can(permission)`: whether `app.permissions` (comma-separated) holds the permission
 * - `app_protect(table, reads, writes)`: puts a table under row security with one policy per command; `reads` and
 *   `writes` are SQL conditions over the row
 */
export function helperSql(options: HelperSqlOptions = {}): string {
	const ns = identifier(options.namespace ?? "app", "namespace");
	return [
		`CREATE FUNCTION ${ns}_setting(name text) RETURNS text LANGUAGE sql STABLE AS $$
	SELECT nullif(current_setting('${ns}.' || name, true), '')
$$;`,
		`CREATE FUNCTION ${ns}_can(permission text) RETURNS boolean LANGUAGE sql STABLE AS $$
	SELECT permission = ANY (string_to_array(coalesce(current_setting('${ns}.permissions', true), ''), ','))
$$;`,
		`CREATE FUNCTION ${ns}_protect(tbl regclass, reads text, writes text) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
	EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
	EXECUTE format('CREATE POLICY row_read ON %s FOR SELECT USING (%s)', tbl, reads);
	EXECUTE format('CREATE POLICY row_insert ON %s FOR INSERT WITH CHECK (%s)', tbl, writes);
	EXECUTE format('CREATE POLICY row_update ON %s FOR UPDATE USING (%s) WITH CHECK (%s)', tbl, writes, writes);
	EXECUTE format('CREATE POLICY row_delete ON %s FOR DELETE USING (%s)', tbl, writes);
END
$fn$;`,
	].join("--> statement-breakpoint\n");
}

/**
 * Creates the role requests run as and grants it the tables. Run after every migration (new tables are granted too,
 * and a database restored on another server gets the role back: roles are not part of a dump). Safe to run again.
 */
export function roleSql(role: string, schema = "public"): string {
	const r = identifier(role, "role");
	const s = identifier(schema, "schema");
	return `DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN
		CREATE ROLE ${r} NOLOGIN;
	END IF;
END
$$;
-- The app's login role switches to it per query (not needed for a superuser, harmless then)
DO $$
BEGIN
	IF NOT pg_has_role(current_user, '${r}', 'MEMBER') THEN
		EXECUTE format('GRANT ${r} TO %I', current_user);
	END IF;
END
$$;
GRANT USAGE ON SCHEMA ${s} TO ${r};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${s} TO ${r};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${s} TO ${r};`;
}
