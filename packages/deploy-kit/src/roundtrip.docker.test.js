// The whole round trip with real containers: needs docker, so it is not part of test:unit (pnpm test:docker).
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KIT_DIR, sync } from "./index.js";

/** @type {string} */
let dir;
beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), "deploy-kit-roundtrip-"));
	sync(dir);
	copyFileSync(join(KIT_DIR, "compose.example.yml"), join(dir, "compose.yml"));
	writeFileSync(join(dir, "scripts/restore-test.env"), 
		// Lines a shell would trip over or run: the scripts read the file, they do not source it
		"DB_USER=app_owner\nDB_PASSWORD=test-password\nDB_NAME=app_db\nMAIL_FROM=App <noreply@example.com>\nNOTE=see docs > compose.yml\n",
	);
	// With the app, so the test also sees it stopped and started again
	writeFileSync(join(dir, "deploy-kit.conf"), `NAME=kit-fixture-${process.pid}\nRESTORE_TEST_SERVICES="db db-backup backup web"\n`);
});
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("backup-restore-test.sh", () => {
	it("backs a row and a file up, wipes them, and has them back after restore.sh", () => {
		const result = spawnSync("bash", [join(dir, "scripts/backup-restore-test.sh")], { encoding: "utf8" });
		const output = result.stdout + result.stderr;
		expect(output).toContain("Backup and restore round trip OK.");
		expect(result.status).toBe(0);
		expect(output).toContain("==> Stopping web");
		expect(output).toContain("==> Starting web");
		expect(output).toMatch(/database dump: app_db-\d{8}-\d{6}\.dump/);
		expect(output).toMatch(/files:\s+1\n/);
	}, 600_000);

	it("refuses to run where a .env exists", () => {
		writeFileSync(join(dir, ".env"), "DB_USER=real\n");
		const result = spawnSync("bash", [join(dir, "scripts/backup-restore-test.sh")], { encoding: "utf8" });
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("Refusing to run: .env exists here");
	});
});
