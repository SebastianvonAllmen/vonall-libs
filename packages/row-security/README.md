# @vonall/row-security

PostgreSQL row-level security for a Node app. A request's queries run as a restricted database role with the
request's settings on the connection; the tables' policies decide which rows it reads and writes. A handler that
forgets a `WHERE` returns nothing instead of everything.

Works with `pg` and anything on top of it (Drizzle). No framework needed.

## Use

```ts
// db.ts
import { createRowSecurity } from "@vonall/row-security";
import { drizzle } from "drizzle-orm/node-postgres";

type Context = { userId: string; organizationId: string | null; permissions: string[] };

export const rowSecurity = createRowSecurity<Context>({
	role: "myapp_user",
	settings: {
		user_id: (c) => c.userId,
		org_id: (c) => c.organizationId,
		permissions: (c) => c.permissions, // a list is joined with commas
	},
	probeTable: "project",
});

export const db = drizzle(new rowSecurity.Pool({ connectionString }));
```

```ts
// hooks.server.ts: every signed-in request runs restricted
export const handle = ({ event, resolve }) =>
	rowSecurity.run(event.locals.user ? contextOf(event) : null, () => resolve(event));
```

| | |
| --- | --- |
| `run(context, fn)` | `fn` and everything it starts is restricted to the context; `null` runs as the app itself |
| `runAsSystem(fn)` | unrestricted inside a request: what the app does on its own behalf (a job, a lookup before login) |
| `current()` | the running context, `null` outside a request |
| `missing(pool)` | at start: what the database lacks to restrict requests, or `null` |
| `disable()` | turns the restriction off for this process (a development database without the role) |
| `enforced()` | whether requests are restricted: false after `disable()`, for a status page |

Outside `run` (start, sign-in, jobs, webhooks) queries run as the app's own database login, which the policies do
not restrict.

Options: `role`, `settings`, `probeTable` (a protected table, for `missing`), and `namespace`, the prefix of the
settings on the connection (default `app`: `app.user_id`). Give `helperSql({ namespace })` the same one.

At start, the app checks that the database can restrict requests:

```ts
const problem = await rowSecurity.missing(pool); // "the role myapp_user does not exist; …" | null
if (problem && !dev) throw new Error(`Row security: ${problem}`); // never serve unrestricted
if (problem) rowSecurity.disable(); // a development database without the role: say so in the log
```

## Adopting it in a Drizzle project

1. `db.ts`: `createRowSecurity` and `drizzle(new rowSecurity.Pool(…))`, as above. `hooks.server.ts`: `run` around
   `resolve`, after the handle that sets the user; `missing` at start.
2. Every script that migrates a database (the migrator, and those that set up test and e2e databases) calls
   `setUpDatabaseRoles(ownerPool, { role, appLogin })` after the migrations: see "Two logins".
3. One migration holds the helpers. `drizzle-kit generate --custom --name row_security` makes an empty one; paste in
   what `node -e 'import("@vonall/row-security/sql").then((m) => console.log(m.helperSql()))'` prints.
4. Each table: after `drizzle-kit generate`, append `SELECT app_protect('<table>', $$reads$$, $$writes$$);` to the
   generated migration, after a `--> statement-breakpoint` line. `probeTable` names one such table.
5. The coverage test ("No table without a decision"), so the next table cannot be forgotten.

Leave the tables unmarked in Drizzle (no `.enableRLS()`, no `pgPolicy`): `app_protect` enables row security and
writes the policies, and `generate` works from its own snapshots, so it never touches them. `drizzle-kit push`
compares with the live database and is not tested with this: on a database that must be protected, use the
migrations.

## Two logins

The app must not run as a superuser or as the owner of the tables: SQL run as the app (an injection) could then
switch row security off, drop the policies, create roles or run `COPY … TO PROGRAM`. So:

| Login | Used by | Is |
| --- | --- | --- |
| the owner (`MIGRATION_DATABASE_URL`) | migrations, backups, restores | a superuser, owns the tables |
| the app (`DATABASE_URL`) | the running app | `NOSUPERUSER`, not the owner, `BYPASSRLS`, member of `role`, rights on the rows only |
| `role` | a signed-in user's request, per query | `NOLOGIN`, no `BYPASSRLS`: the policies apply |

## What it does not do

Row security here catches the query that forgot its condition: it returns the user's rows instead of everyone's. It
is no wall against SQL injection. Whoever gets their own SQL run inside a request can leave the role (`RESET ROLE`)
or change the settings, and then reads what the app's login reads: every row. The two logins limit that to rows; they
keep the policies, the tables, the roles and the server out of reach.

A view reads as its owner, past the policies. The role therefore gets no rights on a view unless it is created
`WITH (security_invoker = true)`, and none on a materialized view.

The app login's password is sent to the database as a parameter when the migrations set the login up: a server that
logs parameters (`log_parameter_max_length`, `log_statement = 'all'` with bind logging) writes it to its log.

After every migration, as the owner:

```ts
import { loginOfUrl, setUpDatabaseRoles } from "@vonall/row-security";

await setUpDatabaseRoles(ownerPool, {
	role: "myapp_user",
	appLogin: process.env.MIGRATION_DATABASE_URL ? loginOfUrl(process.env.DATABASE_URL) : undefined,
});
```

It creates the role and the login, or updates them (password included), and brings both back on a restored
database. With one URL for both it returns `"same-login"` and changes nothing.

At start, the app checks what it runs as:

```ts
import { appLoginOf, tooMightyLogin } from "@vonall/row-security";

const problem = tooMightyLogin(await appLoginOf(pool)); // "is a superuser and owns the tables" | null
if (problem && !dev) throw new Error(`The app's database login ${problem}`);
```

`setUpDatabaseRoles` and the check work without row security too (leave `role` out): the login then gets no
`BYPASSRLS`.

## The SQL

```ts
import { helperSql, roleSql } from "@vonall/row-security/sql";
```

- `helperSql()` goes into one migration. It creates `app_setting(name)`, `app_can(permission)` and
  `app_protect(table, reads, writes)`.
- `roleSql("myapp_user")` and `appLoginSql({ role })` are what `setUpDatabaseRoles` runs, for a migration script
  that is not Node.

A table's migration then says who reads and who writes its rows:

```sql
SELECT app_protect('project',
	$$owner_id = app_setting('user_id') OR (organization_id = app_setting('org_id') AND app_can('project:viewAll'))$$,
	$$owner_id = app_setting('user_id')$$);
```

## No table without a decision

```ts
import { rowSecurityCoverage } from "@vonall/row-security/testing";

it("covers every table", () => {
	const coverage = rowSecurityCoverage({
		schemaDir: "src/lib/schema",
		migrationsDir: "drizzle",
		without: ["session", "verification"], // guarded another way
	});
	expect(coverage.undecided).toEqual([]);
	expect(coverage.contradictory).toEqual([]);
	expect(coverage.gone).toEqual([]);
});
```

A new table fails this test until its migration calls `app_protect` or the table is listed in `without`.

It reads the files as text and finds `pgTable("name"` written out. Tables built another way (by a function, by a
library such as better-auth's) go in `also: ["user", "account"]`, and then need their decision like the rest. Keep the
test file outside the schema folder: drizzle-kit loads every file in there.

## Good to know

- The role and setting names are written into SQL, so they must be lower-case identifiers; anything else throws.
- A connection is switched per query, or per transaction when checked out with `connect()`, and switched back on
  release. One that cannot be switched back is closed.
- `run` awaits the result itself. A query only built inside and awaited outside would otherwise run unrestricted.
- Policies do not apply to the owner of a table, nor to a login with `BYPASSRLS`. Migrations and seeds run as the
  owner, the app as its own login, requests as the role.
- A password is part of a URL: letters and digits only spare the encoding (`openssl rand -hex 24`).
