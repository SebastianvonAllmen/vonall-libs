// A test for the Product: no table is left without a decision about who reads its rows.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type CoverageOptions = {
	/** The folder of the Drizzle table files. */
	schemaDir: string;
	/** The folder of the SQL migrations. */
	migrationsDir: string;
	/**
	 * Tables the schema folder does not spell out as `pgTable("name"`: built by a function, or owned by a library
	 * (better-auth's). They need a decision like every other.
	 */
	also?: string[];
	/** Tables left without row security on purpose (guarded another way), each a decision worth a comment. */
	without?: string[];
	/** The file endings read. Defaults ".ts" and ".sql". */
	schemaExtension?: string;
	/** The name of the protect function. Default "app_protect". */
	protectFunction?: string;
};

export type Coverage = {
	/** Every `pgTable("…")` of the schema, and those of `also` */
	tables: string[];
	/** Every table a migration puts under row security */
	protectedTables: string[];
	/** Tables neither protected nor listed in `without`: must be empty */
	undecided: string[];
	/** Tables both protected and listed in `without`: must be empty */
	contradictory: string[];
	/** Names protected or listed in `without` that are no table of the schema any more: must be empty */
	gone: string[];
};

function read(dir: string, extension: string): string {
	// Subfolders too: a table in one is a table
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(extension))
		.map((file) => readFileSync(join(dir, file), "utf8"))
		.join("\n");
}

/**
 * Reads the schema and the migrations and says which tables no policy covers. In a test:
 *
 *   const c = rowSecurityCoverage({ schemaDir: "src/lib/schema", migrationsDir: "drizzle", without: ["session"] });
 *   expect(c.undecided).toEqual([]); expect(c.contradictory).toEqual([]); expect(c.gone).toEqual([]);
 *
 * A new table then fails the test until its migration calls `app_protect` for it or it is listed as left out.
 */
export function rowSecurityCoverage(options: CoverageOptions): Coverage {
	const { schemaDir, migrationsDir, also = [], without = [], schemaExtension = ".ts", protectFunction = "app_protect" } = options;
	const written = [...read(schemaDir, schemaExtension).matchAll(/pgTable\(\s*["']([^"']+)["']/g)].map((m) => m[1]);
	const tables = [...new Set([...written, ...also])];
	const protectedTables = [...read(migrationsDir, ".sql").matchAll(new RegExp(`${protectFunction}\\('([^']+)'`, "g"))].map((m) => m[1]);
	return {
		tables,
		protectedTables,
		undecided: tables.filter((table) => !protectedTables.includes(table) && !without.includes(table)),
		contradictory: protectedTables.filter((table) => without.includes(table)),
		gone: [...protectedTables, ...without].filter((table) => !tables.includes(table)),
	};
}
