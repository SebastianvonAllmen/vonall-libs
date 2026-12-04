import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appLoginOf, createRowSecurity, loginOfUrl, setUpDatabaseRoles, tooMightyLogin } from "./index.js";
import { helperSql, roleSql } from "./sql.js";

// The repository's .env may move the test database (tooling/db/config.ts recreates the same one before the run)
config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://postgres:postgres@localhost:5437/vonall_test";

type Context = { userId: string; permissions: string[] };

const rls = createRowSecurity<Context>({
	role: "vonall_row_user",
	settings: { user_id: (c) => c.userId, permissions: (c) => c.permissions },
	probeTable: "boat",
});
const pool = new rls.Pool({ connectionString: TEST_DATABASE_URL, max: 3 });

const ada: Context = { userId: "ada", permissions: [] };
const bob: Context = { userId: "bob", permissions: [] };
const harbourMaster: Context = { userId: "max", permissions: ["boats:viewAll"] };

const names = async () => (await pool.query<{ name: string }>("SELECT name FROM boat ORDER BY name")).rows.map((row) => row.name);

beforeAll(async () => {
	// As the owner of the tables: nothing here runs inside a request
	await pool.query("CREATE TABLE boat (id serial PRIMARY KEY, owner text NOT NULL, name text NOT NULL)");
	for (const statement of helperSql().split("--> statement-breakpoint")) await pool.query(statement);
	await pool.query(`SELECT app_protect('boat', $$owner = app_setting('user_id') OR app_can('boats:viewAll')$$, $$owner = app_setting('user_id')$$)`);
	await pool.query(roleSql("vonall_row_user"));
	await pool.query("INSERT INTO boat (owner, name) VALUES ('ada', 'Albatros'), ('bob', 'Bise')");
});

afterAll(async () => {
	await pool.end();
});

describe("a request", () => {
	it("reads only the rows its policies allow, without any WHERE", async () => {
		expect(await rls.run(ada, names)).toEqual(["Albatros"]);
		expect(await rls.run(bob, names)).toEqual(["Bise"]);
	});

	it("reads more with a permission", async () => {
		expect(await rls.run(harbourMaster, names)).toEqual(["Albatros", "Bise"]);
	});

	it("cannot change another user's row: the update touches nothing", async () => {
		const result = await rls.run(ada, () => pool.query("UPDATE boat SET name = 'Mine' WHERE name = 'Bise'"));
		expect(result.rowCount).toBe(0);
		// Reading is not writing: the harbour master sees Bise and still cannot rename it
		const master = await rls.run(harbourMaster, () => pool.query("UPDATE boat SET name = 'Mine' WHERE name = 'Bise'"));
		expect(master.rowCount).toBe(0);
		expect(await names()).toEqual(["Albatros", "Bise"]);
	});

	it("cannot insert a row for someone else", async () => {
		await expect(rls.run(ada, () => pool.query("INSERT INTO boat (owner, name) VALUES ('bob', 'Planted')"))).rejects.toThrow(/row-level security/);
		await rls.run(ada, () => pool.query("INSERT INTO boat (owner, name) VALUES ('ada', 'Zweitboot')"));
		expect(await rls.run(ada, names)).toEqual(["Albatros", "Zweitboot"]);
		await pool.query("DELETE FROM boat WHERE name = 'Zweitboot'");
	});

	it("stays restricted for a whole transaction on a checked-out connection", async () => {
		await rls.run(ada, async () => {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				expect((await client.query("SELECT name FROM boat")).rows).toHaveLength(1);
				expect((await client.query("DELETE FROM boat WHERE owner = 'bob'")).rowCount).toBe(0);
				await client.query("COMMIT");
			} finally {
				client.release();
			}
		});
	});

	it("keeps two requests apart while they run at the same time", async () => {
		const slow = (context: Context) => rls.run(context, async () => {
			await pool.query("SELECT pg_sleep(0.05)");
			return names();
		});
		const [a, b, all] = await Promise.all([slow(ada), slow(bob), slow(harbourMaster)]);
		expect(a).toEqual(["Albatros"]);
		expect(b).toEqual(["Bise"]);
		expect(all).toEqual(["Albatros", "Bise"]);
	});

	it("restricts a query that is built inside and awaited outside", async () => {
		// run() awaits the result itself: the promise below is already settled as ada when it leaves
		const pending = rls.run(ada, () => pool.query("SELECT name FROM boat"));
		expect((await pending).rows).toHaveLength(1);
	});

	it("knows its context, and none outside or as the system", async () => {
		expect(rls.current()).toBeNull();
		await rls.run(ada, async () => {
			expect(rls.current()).toBe(ada);
			await rls.runAsSystem(() => expect(rls.current()).toBeNull());
		});
	});
});

describe("outside a request", () => {
	it("the app's own user sees everything", async () => {
		expect(await names()).toEqual(["Albatros", "Bise"]);
	});

	it("runAsSystem lifts the restriction inside a request, and only there", async () => {
		await rls.run(ada, async () => {
			expect(await rls.runAsSystem(names)).toEqual(["Albatros", "Bise"]);
			expect(await names()).toEqual(["Albatros"]);
		});
	});

	it("gets a clean connection back after a request used it", async () => {
		const single = new rls.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
		try {
			await rls.run(ada, () => single.query("SELECT 1"));
			const { rows } = await single.query<{ role: string; user_id: string }>("SELECT current_user AS role, current_setting('app.user_id', true) AS user_id");
			expect(rows[0].role).not.toBe("vonall_row_user");
			expect(rows[0].user_id).toBe("");
			expect((await single.query("SELECT name FROM boat")).rows).toHaveLength(2);
		} finally {
			await single.end();
		}
	});
});

describe("the start-up check", () => {
	it("finds nothing missing once the role and the policies exist", async () => {
		expect(await rls.missing(pool)).toBeNull();
	});

	it("names a missing role", async () => {
		const other = createRowSecurity<Context>({ role: "no_such_role", settings: { user_id: (c) => c.userId }, probeTable: "boat" });
		expect(await other.missing(pool)).toMatch(/the role no_such_role does not exist/);
	});

	it("names a probe table that is not under row security", async () => {
		await pool.query("CREATE TABLE IF NOT EXISTS open_table (id int)");
		const other = createRowSecurity<Context>({ role: "vonall_row_user", settings: { user_id: (c) => c.userId }, probeTable: "open_table" });
		expect(await other.missing(pool)).toMatch(/open_table is not under row security/);
	});

	it("when turned off, requests are no longer restricted but still carry their settings", async () => {
		const off = createRowSecurity<Context>({ role: "vonall_row_user", settings: { user_id: (c) => c.userId, permissions: (c) => c.permissions } });
		const offPool = new off.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
		try {
			off.disable();
			expect(off.enforced()).toBe(false);
			const rows = await off.run(ada, async () => (await offPool.query<{ n: string; who: string }>("SELECT count(*) AS n, app_setting('user_id') AS who FROM boat")).rows);
			expect(rows[0]).toEqual({ n: "2", who: "ada" });
		} finally {
			await offPool.end();
		}
	});
});

describe("the app's own login", () => {
	// A password with what breaks naive quoting
	const password = "p@ss'word\"1";
	const appUrl = Object.assign(new URL(TEST_DATABASE_URL), { username: "vonall_app_login", password: encodeURIComponent(password) }).toString();
	let app: InstanceType<typeof rls.Pool>;

	beforeAll(async () => {
		expect(loginOfUrl(appUrl)).toEqual({ login: "vonall_app_login", password });
		expect(await setUpDatabaseRoles(pool, { role: "vonall_row_user", appLogin: loginOfUrl(appUrl) })).toBe("done");
		app = new rls.Pool({ connectionString: appUrl, max: 2 });
	});

	afterAll(async () => {
		await app.end();
	});

	const namesAs = async () => (await app.query<{ name: string }>("SELECT name FROM boat ORDER BY name")).rows.map((row) => row.name);

	it("is neither a superuser nor the owner, unlike the login of the migrations", async () => {
		expect(await appLoginOf(app)).toMatchObject({ superuser: false, ownsTables: false, createsRoles: false, createsDatabases: false, replicates: false });
		expect(tooMightyLogin(await appLoginOf(app))).toBeNull();
		expect(tooMightyLogin(await appLoginOf(pool))).toBe("is a superuser and owns the tables");
		expect(tooMightyLogin({ superuser: false, ownsTables: true })).toBe("owns the tables");
	});

	it("says the same inside a request, where the role is switched", async () => {
		expect(await rls.run(ada, () => appLoginOf(app))).toMatchObject({ superuser: false, ownsTables: false, createsRoles: false, createsDatabases: false, replicates: false });
	});

	it("sees every row outside a request and only its own inside one", async () => {
		expect(await namesAs()).toEqual(["Albatros", "Bise"]);
		expect(await rls.run(ada, namesAs)).toEqual(["Albatros"]);
		expect(await rls.missing(app)).toBeNull();
	});

	it("cannot switch row security off, drop a policy, change a helper, create a role or reach the server", async () => {
		for (const sql of [
			"ALTER TABLE boat DISABLE ROW LEVEL SECURITY",
			"DROP POLICY row_read ON boat",
			"CREATE OR REPLACE FUNCTION app_can(permission text) RETURNS boolean LANGUAGE sql AS 'SELECT true'",
			"CREATE ROLE intruder",
			"COPY boat TO PROGRAM 'cat'",
			"DROP TABLE boat",
			"SET ROLE postgres",
		]) {
			await expect(app.query(sql), sql).rejects.toThrow(/must be owner|permission denied|must be superuser|pg_execute_server_program/);
		}
	});

	it("gains nothing with RESET ROLE inside a request but the app's own reach", async () => {
		await rls.run(ada, async () => {
			const client = await app.connect();
			try {
				await client.query("RESET ROLE");
				expect((await client.query<{ s: boolean }>("SELECT rolsuper AS s FROM pg_roles WHERE rolname = current_user")).rows[0].s).toBe(false);
				await expect(client.query("ALTER TABLE boat DISABLE ROW LEVEL SECURITY")).rejects.toThrow(/must be owner/);
			} finally {
				client.release();
			}
		});
	});

	it("is set up again without harm, with a new password too", async () => {
		expect(await setUpDatabaseRoles(pool, { role: "vonall_row_user", appLogin: loginOfUrl(appUrl) })).toBe("done");
		expect(await namesAs()).toEqual(["Albatros", "Bise"]);
		// Nothing of the password stays on the connection
		expect((await pool.query<{ p: string | null }>("SELECT current_setting('app.app_password', true) AS p")).rows[0].p ?? "").toBe("");
	});

	it("reaches a table a later migration adds", async () => {
		await pool.query("CREATE TABLE harbour (id serial PRIMARY KEY, name text)");
		await pool.query("INSERT INTO harbour (name) VALUES ('Thun')");
		expect((await app.query("SELECT name FROM harbour")).rows).toHaveLength(1);
		await app.query("INSERT INTO harbour (name) VALUES ('Spiez')");
	});

	it("leaves the owner alone when the app would log in as it", async () => {
		expect(await setUpDatabaseRoles(pool, { appLogin: loginOfUrl(TEST_DATABASE_URL) })).toBe("same-login");
		expect((await appLoginOf(pool)).superuser).toBe(true);
	});

	it("without a role, the login gets no BYPASSRLS", async () => {
		await setUpDatabaseRoles(pool, { appLogin: { login: "vonall_plain_login", password: "x" } });
		const { rows } = await pool.query<{ b: boolean; s: boolean }>("SELECT rolbypassrls AS b, rolsuper AS s FROM pg_roles WHERE rolname = 'vonall_plain_login'");
		expect(rows[0]).toEqual({ b: false, s: false });
	});
});

describe("the ways around it a review found", () => {
	it("restricts the callback forms of query and connect too", async () => {
		const viaQuery = await rls.run(ada, () => new Promise<string[]>((resolve, reject) => pool.query("SELECT name FROM boat ORDER BY name", (error: Error | undefined, result: { rows: { name: string }[] }) => (error ? reject(error) : resolve(result.rows.map((row) => row.name))))));
		expect(viaQuery).not.toContain("Bise");
		const viaConnect = await rls.run(
			ada,
			() =>
				new Promise<string>((resolve, reject) =>
					pool.connect((error, client, done) => {
						if (error || !client) return reject(error);
						client.query<{ current_user: string }>("SELECT current_user").then((result) => {
							done();
							resolve(result.rows[0].current_user);
						}, reject);
					}),
				),
		);
		expect(viaConnect).toBe("vonall_row_user");
		// And the connection came back clean
		expect(await names()).toContain("Bise");
	});

	it("restricts a request whose context is an empty string or zero", async () => {
		const byName = createRowSecurity<string>({ role: "vonall_row_user", settings: { user_id: (name) => name } });
		const namePool = new byName.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
		try {
			expect((await byName.run("", () => namePool.query("SELECT current_user, (SELECT count(*)::int FROM boat) AS boats"))).rows[0]).toEqual({ current_user: "vonall_row_user", boats: 0 });
			expect(await byName.run("", () => byName.current())).toBe("");
		} finally {
			await namePool.end();
		}
	});

	it("does not hand the next request a connection that was given back inside a transaction", async () => {
		const single = new rls.Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
		try {
			await rls.run(ada, async () => {
				const client = await single.connect();
				await client.query("BEGIN");
				client.release();
			});
			const seen = await rls.run(bob, async () => {
				const client = await single.connect();
				try {
					await client.query("BEGIN");
					await client.query("ROLLBACK");
					return (await client.query<{ user_id: string }>("SELECT app_setting('user_id') AS user_id")).rows[0].user_id;
				} finally {
					client.release();
				}
			});
			expect(seen).toBe("bob");
		} finally {
			await single.end();
		}
	});

	it("throws at once on a second release, and refuses a list entry with a comma", async () => {
		await rls.run(ada, async () => {
			const client = await pool.connect();
			client.release();
			expect(() => client.release()).toThrow("already been released");
		});
		await expect(rls.run({ userId: "eve", permissions: ["x,boats:viewAll"] }, names)).rejects.toThrow("an entry with a comma");
		expect(await names()).toContain("Bise");
	});

	it("keeps a view that reads as its owner from the role, and lets one with security_invoker through", async () => {
		await pool.query("CREATE VIEW boat_names AS SELECT name FROM boat");
		await pool.query("CREATE VIEW own_boat_names WITH (security_invoker = true) AS SELECT name FROM boat");
		await pool.query("CREATE MATERIALIZED VIEW boat_count AS SELECT count(*) AS boats FROM boat");
		try {
			await pool.query(roleSql("vonall_row_user"));
			await expect(rls.run(ada, () => pool.query("SELECT name FROM boat_names"))).rejects.toThrow(/permission denied/);
			await expect(rls.run(ada, () => pool.query("SELECT boats FROM boat_count"))).rejects.toThrow(/permission denied/);
			const own = await rls.run(ada, () => pool.query<{ name: string }>("SELECT name FROM own_boat_names"));
			expect(own.rows.map((row) => row.name)).not.toContain("Bise");
			expect(own.rows.length).toBeGreaterThan(0);
		} finally {
			await pool.query("DROP MATERIALIZED VIEW boat_count; DROP VIEW boat_names; DROP VIEW own_boat_names");
		}
	});

	it("calls a login that may create roles or databases too mighty", async () => {
		await pool.query("DROP ROLE IF EXISTS vonall_row_creator; CREATE ROLE vonall_row_creator LOGIN PASSWORD 'pw' CREATEROLE CREATEDB");
		const url = new URL(TEST_DATABASE_URL);
		url.username = "vonall_row_creator";
		url.password = "pw";
		const creator = new rls.Pool({ connectionString: url.href, max: 1 });
		try {
			expect(tooMightyLogin(await appLoginOf(creator))).toBe("may create roles and may create databases");
		} finally {
			await creator.end();
			await pool.query("DROP ROLE vonall_row_creator");
		}
	});
});
