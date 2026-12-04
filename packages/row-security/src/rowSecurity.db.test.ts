import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRowSecurity } from "./index.js";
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
