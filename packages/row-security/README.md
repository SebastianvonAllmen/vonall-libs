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

Outside `run` (start, sign-in, jobs, webhooks) queries run as the app's own database user, who owns the tables and
is not restricted. The pool
switches to `role` per query, so a superuser login works too.

## The SQL

```ts
import { helperSql, roleSql } from "@vonall/row-security/sql";
```

- `helperSql()` goes into one migration. It creates `app_setting(name)`, `app_can(permission)` and
  `app_protect(table, reads, writes)`.
- `roleSql("myapp_user")` runs after every migration: it creates the role and grants it the tables, new ones included.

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

## Good to know

- The role and setting names are written into SQL, so they must be lower-case identifiers; anything else throws.
- A connection is switched per query, or per transaction when checked out with `connect()`, and switched back on
  release. One that cannot be switched back is closed.
- `run` awaits the result itself. A query only built inside and awaited outside would otherwise run unrestricted.
- Policies do not apply to the owner of a table. Keep migrations, seeds and jobs on the owner; requests on the role.
