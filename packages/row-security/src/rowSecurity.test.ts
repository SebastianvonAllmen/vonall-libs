import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createRowSecurity } from "./index.js";
import { helperSql, roleSql } from "./sql.js";
import { rowSecurityCoverage } from "./testing.js";

describe("names written into SQL", () => {
	it("refuses anything but a plain identifier", () => {
		expect(() => roleSql("app_user; DROP TABLE boat")).toThrow(/identifier/);
		expect(() => helperSql({ namespace: "App" })).toThrow(/identifier/);
		expect(() => createRowSecurity({ role: "ok", settings: { "user-id": () => "x" } })).toThrow(/identifier/);
		expect(() => createRowSecurity({ role: "ok", settings: {}, probeTable: "boat; --" })).toThrow(/identifier/);
	});

	it("takes another namespace", () => {
		expect(helperSql({ namespace: "acme" })).toContain("CREATE FUNCTION acme_protect(");
	});
});

describe("rowSecurityCoverage", () => {
	const dir = mkdtempSync(join(tmpdir(), "vonall-rls-"));
	const schemaDir = join(dir, "schema");
	const migrationsDir = join(dir, "drizzle");
	mkdirSync(schemaDir);
	mkdirSync(migrationsDir);
	writeFileSync(join(schemaDir, "boat.sql.ts"), `export const boat = pgTable("boat", {});\nexport const log = pgTable(\n\t"log_entry", {});`);
	writeFileSync(join(schemaDir, "auth.sql.ts"), `export const session = pgTable("session", {});`);
	writeFileSync(join(migrationsDir, "0001.sql"), `SELECT app_protect('boat', $$true$$, $$true$$);`);

	it("finds the table no migration protects", () => {
		const coverage = rowSecurityCoverage({ schemaDir, migrationsDir, without: ["session"] });
		expect(coverage.tables.sort()).toEqual(["boat", "log_entry", "session"]);
		expect(coverage.undecided).toEqual(["log_entry"]);
		expect(coverage.contradictory).toEqual([]);
		expect(coverage.gone).toEqual([]);
	});

	it("counts the tables the schema folder does not spell out", () => {
		const coverage = rowSecurityCoverage({ schemaDir, migrationsDir, also: ["account", "boat"], without: ["session", "log_entry"] });
		expect(coverage.tables.sort()).toEqual(["account", "boat", "log_entry", "session"]);
		expect(coverage.undecided).toEqual(["account"]);
	});

	it("finds a table listed twice and one that is gone", () => {
		const coverage = rowSecurityCoverage({ schemaDir, migrationsDir, without: ["session", "boat", "log_entry", "harbour"] });
		expect(coverage.undecided).toEqual([]);
		expect(coverage.contradictory).toEqual(["boat"]);
		expect(coverage.gone).toEqual(["harbour"]);
	});
});
