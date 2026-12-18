import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KIT_DIR, KIT_FILES, check, sync } from "./index.js";

/** @type {string} */
let dir;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "deploy-kit-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const GIT_ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };

/**
 * @param {string} cwd
 * @param {...string} args
 */
function git(cwd, ...args) {
	return execFileSync("git", args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

describe("sync and check", () => {
	it("copies the scripts, executable, and the examples once", () => {
		expect(check(dir).map((p) => p.problem)).toEqual(KIT_FILES.map(() => "missing"));
		const first = sync(dir);
		expect(first.written).toEqual([...KIT_FILES, "ops/backup/daily.conf", "ops/backup/monthly.conf"]);
		expect(statSync(join(dir, "scripts/deploy.sh")).mode & 0o111).not.toBe(0);
		expect(check(dir)).toEqual([]);

		writeFileSync(join(dir, "ops/backup/daily.conf"), "BACKUP_RETENTION_DAYS=30\n");
		expect(sync(dir)).toEqual({ written: [], kept: ["ops/backup/daily.conf", "ops/backup/monthly.conf"] });
		expect(readFileSync(join(dir, "ops/backup/daily.conf"), "utf8")).toBe("BACKUP_RETENTION_DAYS=30\n");
	});

	it("names a script that was changed in the repository, and puts it back", () => {
		sync(dir);
		writeFileSync(join(dir, "scripts/restore.sh"), "#!/bin/sh\n");
		expect(check(dir)).toEqual([{ file: "scripts/restore.sh", problem: "changed" }]);
		expect(spawnSync(process.execPath, [join(KIT_DIR, "..", "src", "cli.js"), "check", dir]).status).toBe(1);
		expect(sync(dir).written).toEqual(["scripts/restore.sh"]);
		expect(spawnSync(process.execPath, [join(KIT_DIR, "..", "src", "cli.js"), "check", dir]).status).toBe(0);
	});

	it("ships scripts bash can read", () => {
		for (const file of KIT_FILES) {
			const shell = file.startsWith("ops/") ? "sh" : "bash";
			expect(spawnSync(shell, ["-n", join(KIT_DIR, file)]).status, file).toBe(0);
		}
	});
});

describe("deploy.sh", () => {
	/** @type {string} */
	let origin;
	/** @type {string} */
	let dev;
	/** @type {string} */
	let server;
	/** @type {string} */
	let bin;

	beforeEach(() => {
		origin = join(dir, "origin.git");
		dev = join(dir, "dev");
		server = join(dir, "server");
		bin = join(dir, "bin");
		mkdirSync(bin);
		// A docker that writes down what it is asked, says which services run, and fails where told
		writeFileSync(
			join(bin, "docker"),
			`#!/usr/bin/env bash
echo "$*" >>"$DOCKER_LOG"
if [[ -n "\${STUB_FAIL:-}" && "$*" =~ $STUB_FAIL ]]; then echo "stub: $* failed" >&2; exit 1; fi
if [[ "$1" == info ]]; then echo /var/lib/docker; fi
if [[ "$1 $2" == "image prune" ]]; then touch "$STUB_PRUNED"; printf 'Deleted Images:\\nuntagged: app:v0\\n\\nTotal reclaimed space: 10.7GB\\n'; fi
if [[ "$1 $2" == "compose ps" && "$*" == *"--status running"* ]]; then
	for service in \${STUB_RUNNING:-}; do [[ "\${@: -1}" == "$service" ]] && echo "id-of-$service"; done
fi
if [[ "$1 $2" == "compose ps" && "$*" == *"--format"* ]]; then echo "web=running"; fi
exit 0
`,
		);
		chmodSync(join(bin, "docker"), 0o755);
		// A df with Docker's data and the checkout on two filesystems, 100 GB free each unless told; Docker's has
		// STUB_DOCKER_FREE_KB_PRUNED free once the images were pruned
		writeFileSync(
			join(bin, "df"),
			`#!/usr/bin/env bash
if [[ "\${@: -1}" == /var/lib/docker ]]; then
	mount=/var/lib/docker free=\${STUB_DOCKER_FREE_KB:-104857600}
	[[ -e "$STUB_PRUNED" ]] && free=\${STUB_DOCKER_FREE_KB_PRUNED:-$free}
else
	mount="/srv/my app" free=\${STUB_FREE_KB:-104857600}
fi
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/stub 209715200 0 $free 50% $mount"
`,
		);
		chmodSync(join(bin, "df"), 0o755);
		// A logger that writes down what would go to the journal
		writeFileSync(join(bin, "logger"), `#!/usr/bin/env bash\necho "$*" >>"$JOURNAL_LOG"\n`);
		chmodSync(join(bin, "logger"), 0o755);

		git(dir, "init", "-q", "--bare", "-b", "main", origin);
		git(dir, "clone", "-q", origin, dev);
		sync(dev);
		writeFileSync(join(dev, ".gitignore"), "var/\n");
		writeFileSync(join(dev, "compose.yml"), "services: {}\n");
		git(dev, "add", "-A");
		git(dev, "commit", "-q", "-m", "first");
		git(dev, "push", "-q", "origin", "HEAD:main");
		git(dir, "clone", "-q", origin, server);
	});

	/**
	 * @param {string} tag
	 * @param {string} [content]
	 */
	function release(tag, content = tag) {
		writeFileSync(join(dev, "compose.yml"), `# ${content}\nservices: {}\n`);
		git(dev, "commit", "-q", "-am", tag);
		git(dev, "tag", tag);
		git(dev, "push", "-q", "origin", "HEAD:main", tag);
	}

	/** @param {Record<string, string>} [env] */
	function deploy(env = {}) {
		const result = spawnSync("bash", [join(server, "scripts/deploy.sh")], {
			env: {
				...process.env,
				...GIT_ENV,
				PATH: `${bin}:${process.env.PATH}`,
				DOCKER_LOG: join(dir, "docker.log"),
				JOURNAL_LOG: join(dir, "journal.log"),
				STUB_PRUNED: join(dir, "pruned"),
				...env,
			},
			encoding: "utf8",
		});
		const logDir = join(server, "var/logs/deploy");
		const log = existsSync(logDir) ? readdirSync(logDir).map((f) => readFileSync(join(logDir, f), "utf8")).join("") : "";
		const docker = existsSync(join(dir, "docker.log")) ? readFileSync(join(dir, "docker.log"), "utf8") : "";
		const deployed = existsSync(join(server, "var/deployed-tag")) ? readFileSync(join(server, "var/deployed-tag"), "utf8").trim() : null;
		const journal = existsSync(join(dir, "journal.log")) ? readFileSync(join(dir, "journal.log"), "utf8") : "";
		return { status: result.status, log, docker, deployed, journal };
	}

	const RUNNING = { STUB_RUNNING: "db-backup backup" };

	it("does nothing without a release tag", () => {
		expect(deploy()).toMatchObject({ status: 0, log: "", docker: "", deployed: null });
	});

	it("checks the newest tag out, pulls and starts, and does nothing the next time", () => {
		release("v1.0.0");
		release("v1.2.0");
		release("v1.10.0");
		const first = deploy();
		expect(first).toMatchObject({ status: 0, deployed: "v1.10.0" });
		expect(first.log).toContain("Deploying v1.10.0 (currently none)");
		expect(first.log).toContain("No backup before the update");
		expect(first.log).toContain("Deployed v1.10.0: web=running");
		expect(first.docker).toContain("compose pull -q");
		expect(first.docker).toContain("compose up -d --remove-orphans");
		expect(readFileSync(join(server, "compose.yml"), "utf8")).toContain("# v1.10.0");

		rmSync(join(dir, "docker.log"));
		expect(deploy()).toMatchObject({ status: 0, docker: "" });
	});

	it("writes every line to the journal too, errors with priority err", () => {
		release("v1.0.0");
		const first = deploy();
		expect(first.journal).toContain("-t deploy -p user.info -- Deploying v1.0.0 (currently none)");
		expect(first.journal).toContain("-p user.info -- Deployed v1.0.0: web=running");
		release("v1.0.1");
		const refused = deploy();
		expect(refused.journal).toContain("-p user.err -- ERROR not deploying v1.0.1");

		writeFileSync(join(server, "deploy-kit.conf"), "NAME=boat-log\n");
		release("v1.0.2");
		expect(deploy({ DEPLOY_WITHOUT_BACKUP: "1" }).journal).toContain("-t boat-log-deploy -p user.info -- Deploying v1.0.2");
	});

	it("takes a backup first when the backup services run, and does not deploy when it fails", () => {
		release("v1.0.0");
		const failed = deploy({ STUB_RUNNING: "db-backup backup", STUB_FAIL: "exec -T db-backup" });
		expect(failed).toMatchObject({ status: 1, deployed: null });
		expect(failed.log).toContain("ERROR the backup before the update failed: not deploying v1.0.0");
		expect(failed.docker).not.toContain("compose pull");

		const done = deploy({ STUB_RUNNING: "db-backup backup" });
		expect(done).toMatchObject({ status: 0, deployed: "v1.0.0" });
		expect(done.log).toContain("Backup before the update written");
		expect(done.docker).toContain("compose exec -T db-backup /backup.sh");
		expect(done.docker).toContain("conf.d/daily.conf");
	});

	it("leaves a tag whose commit is not on the branch undeployed", () => {
		release("v1.0.0");
		deploy();
		git(dev, "checkout", "-q", "-b", "side");
		writeFileSync(join(dev, "compose.yml"), "# unreviewed\n");
		git(dev, "commit", "-q", "-am", "unreviewed");
		git(dev, "tag", "v2.0.0");
		git(dev, "push", "-q", "origin", "v2.0.0");
		const result = deploy(RUNNING);
		expect(result).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(result.log).toMatch(/ERROR not deploying v2\.0\.0 \(its commit [0-9a-f]+ is not on main\)/);
		expect(readFileSync(join(server, "compose.yml"), "utf8")).toContain("# v1.0.0");
		// Said once, not every five minutes
		expect(deploy(RUNNING).log.match(/not deploying v2\.0\.0/g)).toHaveLength(1);

		// It does not hold up a release below it
		git(dev, "checkout", "-q", "main");
		release("v1.0.1");
		expect(deploy(RUNNING)).toMatchObject({ status: 0, deployed: "v1.0.1" });

		// Deleted on origin, it is gone here too
		git(dev, "push", "-q", "origin", ":refs/tags/v2.0.0");
		expect(deploy(RUNNING).status).toBe(0);
		expect(git(server, "tag", "--list", "v2.0.0")).toBe("");
	});

	it("takes a pre-release for no release", () => {
		release("v1.3.0-rc1");
		expect(deploy()).toMatchObject({ status: 0, deployed: null, docker: "" });
		release("v1.3.0");
		expect(deploy()).toMatchObject({ status: 0, deployed: "v1.3.0" });
	});

	it("does not deploy without a backup once something is deployed, unless told to", () => {
		release("v1.0.0");
		deploy();
		release("v1.0.1");
		const refused = deploy();
		expect(refused).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(refused.log).toContain("ERROR not deploying v1.0.1: the backup services (db-backup, backup) do not run");
		expect(refused.docker.match(/compose pull/g)).toHaveLength(1);
		expect(readFileSync(join(server, "compose.yml"), "utf8")).toContain("# v1.0.0");
		// One of the two is not enough
		expect(deploy({ STUB_RUNNING: "db-backup" })).toMatchObject({ status: 1, deployed: "v1.0.0" });

		const forced = deploy({ DEPLOY_WITHOUT_BACKUP: "1" });
		expect(forced).toMatchObject({ status: 0, deployed: "v1.0.1" });
		expect(forced.log).toContain("DEPLOY_WITHOUT_BACKUP=1 is set");
	});

	it("does not go back to older code under a higher tag", () => {
		release("v1.0.0");
		release("v1.1.0");
		deploy();
		git(dev, "tag", "v1.1.1", "v1.0.0");
		git(dev, "push", "-q", "origin", "v1.1.1");
		const result = deploy(RUNNING);
		expect(result).toMatchObject({ status: 1, deployed: "v1.1.0" });
		expect(result.log).toContain("v1.1.1 (it does not continue v1.1.0: it sits on older code)");
	});

	it("says when starting fails, tries again, and takes the backup only once", () => {
		release("v1.0.0");
		deploy();
		release("v1.1.0");
		const failed = deploy({ ...RUNNING, STUB_FAIL: "compose up" });
		expect(failed).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(failed.log).toContain("ERROR starting v1.1.0 failed");
		const again = deploy({ ...RUNNING, STUB_FAIL: "compose up" });
		expect(again.docker.match(/exec -T db-backup/g)).toHaveLength(1);
		expect(again.log).toContain("the one written for v1.1.0 less than an hour ago");
		expect(deploy(RUNNING)).toMatchObject({ status: 0, deployed: "v1.1.0" });
	});

	it("goes back to where it was when the first deploy cannot pull, and reads an empty deployed-tag as none", () => {
		release("v1.0.0");
		mkdirSync(join(server, "var"), { recursive: true });
		writeFileSync(join(server, "var/deployed-tag"), "");
		const result = deploy({ STUB_FAIL: "compose pull" });
		expect(result.status).toBe(1);
		expect(result.log).toContain("going back to none (main)");
		expect(git(server, "symbolic-ref", "--short", "HEAD")).toBe("main");
	});

	it("refuses a checkout with local changes", () => {
		release("v1.0.0");
		writeFileSync(join(server, "compose.yml"), "# edited on the server\n");
		const result = deploy();
		expect(result).toMatchObject({ status: 1, deployed: null });
		expect(result.log).toContain("the checkout has local changes");
	});

	it("goes back to the deployed tag when the images cannot be pulled", () => {
		release("v1.0.0");
		deploy();
		release("v1.1.0");
		const result = deploy({ ...RUNNING, STUB_FAIL: "compose pull" });
		expect(result).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(result.log).toContain("ERROR pulling the images of v1.1.0 failed: going back to v1.0.0");
		expect(readFileSync(join(server, "compose.yml"), "utf8")).toContain("# v1.0.0");
		expect(deploy(RUNNING)).toMatchObject({ status: 0, deployed: "v1.1.0" });
	});

	it("removes the images no container uses after a deploy, and only then", () => {
		release("v1.0.0");
		const first = deploy();
		expect(first.docker).toContain("image prune -a -f");
		expect(first.docker).not.toMatch(/volume|system|container|\brm\b/);
		expect(first.log).toContain("Removed the images no container uses (10.7GB freed), now 100.0 GB free on /srv/my app, 100.0 GB free on /var/lib/docker");

		release("v1.1.0");
		rmSync(join(dir, "docker.log"));
		const failed = deploy({ ...RUNNING, STUB_FAIL: "compose up" });
		expect(failed.status).toBe(1);
		expect(failed.docker).not.toContain("image prune");
		expect(failed.log).toContain("compose: stub: compose up -d --remove-orphans --quiet-pull failed");
		expect(failed.log).toMatch(/ERROR starting v1\.1\.0 failed \(above\): web=running Disk: 100\.0 GB free on \/srv\/my app/);
	});

	it("says why pulling failed and how much disk there is", () => {
		release("v1.0.0");
		const result = deploy({ STUB_FAIL: "compose pull" });
		expect(result.log).toContain("compose: stub: compose pull -q failed");
		expect(result.log).toContain("going back to none (main). Disk: 100.0 GB free on /srv/my app, 100.0 GB free on /var/lib/docker");
	});

	it("removes unused images first when the disk is low, and touches nothing when that is not enough", () => {
		release("v1.0.0");
		const freed = deploy({ STUB_DOCKER_FREE_KB: String(1024 * 1024), STUB_DOCKER_FREE_KB_PRUNED: String(10 * 1024 * 1024) });
		expect(freed).toMatchObject({ status: 0, deployed: "v1.0.0" });
		expect(freed.log).toContain("Low on disk: removed the images no container uses (10.7GB freed), now 100.0 GB free on /srv/my app, 10.0 GB free on /var/lib/docker");
		expect(freed.docker.indexOf("image prune -a -f")).toBeLessThan(freed.docker.indexOf("compose pull"));

		release("v1.1.0");
		rmSync(join(dir, "pruned"));
		rmSync(join(dir, "docker.log"));
		const full = deploy({ ...RUNNING, STUB_DOCKER_FREE_KB: String(1024 * 1024) });
		expect(full).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(full.log).toContain("ERROR not deploying v1.1.0: 1.0 GB free on /var/lib/docker, less than DEPLOY_MIN_FREE_GB=3 also after removing the images no container uses");
		expect(full.journal).toContain("-p user.err -- ERROR not deploying v1.1.0: 1.0 GB free");
		expect(full.docker).toContain("image prune -a -f");
		expect(full.docker).not.toMatch(/exec|compose pull|compose up/);
		expect(readFileSync(join(server, "compose.yml"), "utf8")).toContain("# v1.0.0");
		// Said once, not every five minutes
		expect(deploy({ ...RUNNING, STUB_DOCKER_FREE_KB: String(1024 * 1024) }).log.match(/ERROR not deploying v1\.1\.0/g)).toHaveLength(1);

		// The checkout's filesystem counts too: the logs and the backup archives go there
		const checkout = deploy({ ...RUNNING, STUB_FREE_KB: String(512 * 1024) });
		expect(checkout).toMatchObject({ status: 1, deployed: "v1.0.0" });
		expect(checkout.log).toContain("ERROR not deploying v1.1.0: 0.5 GB free on /srv/my app, less than");

		expect(deploy(RUNNING)).toMatchObject({ status: 0, deployed: "v1.1.0" });
	});

	it("reads DEPLOY_MIN_FREE_GB from deploy-kit.conf; 0 turns the check off", () => {
		release("v1.0.0");
		writeFileSync(join(server, "deploy-kit.conf"), "DEPLOY_MIN_FREE_GB=200\n");
		const refused = deploy();
		expect(refused).toMatchObject({ status: 1, deployed: null });
		expect(refused.log).toContain("100.0 GB free on /srv/my app, 100.0 GB free on /var/lib/docker, less than DEPLOY_MIN_FREE_GB=200");

		writeFileSync(join(server, "deploy-kit.conf"), "DEPLOY_MIN_FREE_GB=2.5\n");
		expect(deploy().log).toContain("ERROR not deploying v1.0.0: DEPLOY_MIN_FREE_GB=2.5 in deploy-kit.conf is not a whole number of GB");

		writeFileSync(join(server, "deploy-kit.conf"), "DEPLOY_MIN_FREE_GB=0\n");
		rmSync(join(dir, "docker.log"));
		const off = deploy({ STUB_FREE_KB: "0", STUB_DOCKER_FREE_KB: "0" });
		expect(off).toMatchObject({ status: 0, deployed: "v1.0.0" });
		expect(off.log).not.toContain("Low on disk");
		expect(off.docker.match(/image prune/g)).toHaveLength(1);
	});

	it("reads the branch and the services from deploy-kit.conf", () => {
		writeFileSync(join(dev, "deploy-kit.conf"), "DEPLOY_BRANCH=release\nDB_BACKUP_SERVICE=dumps\nBACKUP_SERVICE=archive\nBACKUP_CONF=hourly.conf\n");
		git(dev, "add", "-A");
		git(dev, "commit", "-q", "-m", "conf");
		git(dev, "push", "-q", "origin", "HEAD:main", "HEAD:release");
		git(server, "pull", "-q");
		writeFileSync(join(dev, "compose.yml"), "# v1.0.0\n");
		git(dev, "commit", "-q", "-am", "v1.0.0");
		git(dev, "tag", "v1.0.0");
		git(dev, "push", "-q", "origin", "HEAD:release", "v1.0.0");
		const result = deploy({ STUB_RUNNING: "dumps archive" });
		expect(result).toMatchObject({ status: 0, deployed: "v1.0.0" });
		expect(result.docker).toContain("compose exec -T dumps /backup.sh");
		expect(result.docker).toContain("conf.d/hourly.conf");
	});
});

describe("install-deploy-timer.sh", () => {
	/** @param {string} conf */
	function dryRun(conf) {
		sync(dir);
		if (conf) writeFileSync(join(dir, "deploy-kit.conf"), conf);
		return spawnSync("bash", [join(dir, "scripts/install-deploy-timer.sh")], { env: { ...process.env, DRY_RUN: "1" }, encoding: "utf8" });
	}

	it("names the timer after the project", () => {
		const result = dryRun("NAME=boat-log\n");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("boat-log-deploy.{service,timer}");
	});

	it("refuses a checkout whose path would break the unit file", () => {
		const spaced = join(dir, "my server");
		mkdirSync(spaced);
		sync(spaced);
		writeFileSync(join(spaced, "deploy-kit.conf"), "NAME=boat-log\n");
		const result = spawnSync("bash", [join(spaced, "scripts/install-deploy-timer.sh")], { env: { ...process.env, DRY_RUN: "1" }, encoding: "utf8" });
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("The path of the checkout");
	});

	it("asks for the name, and refuses one that is no unit name", () => {
		expect(dryRun("").stderr).toContain("Set NAME in deploy-kit.conf");
		const bad = dryRun('NAME="Boat Log"\n');
		expect(bad.status).toBe(2);
		expect(bad.stderr).toContain("lower-case letters");
	});
});

describe("ops/db-backup/backup.sh", () => {
	/** @type {string} */
	let backups;
	/** @type {string} */
	let bin;

	beforeEach(() => {
		backups = join(dir, "backups");
		bin = join(dir, "bin");
		mkdirSync(bin);
		// A pg_dump that writes its file, or fails after starting it
		writeFileSync(join(bin, "pg_dump"), `#!/bin/sh\nwhile [ "$1" != "-f" ]; do shift; done\necho dump >"$2"\n[ -z "\${STUB_FAIL:-}" ]\n`);
		chmodSync(join(bin, "pg_dump"), 0o755);
	});

	/** @param {Record<string, string>} [env] */
	function dump(env = {}) {
		return spawnSync("sh", [join(KIT_DIR, "ops/db-backup/backup.sh")], {
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BACKUP_DIR: backups, PGDATABASE: "app", ...env },
			encoding: "utf8",
		});
	}

	/** @param {string} folder */
	const dumps = (folder) => readdirSync(join(backups, folder)).filter((f) => f.endsWith(".dump")).sort();

	it("writes the dump once and links it as the day's, the week's and the month's", () => {
		const result = dump();
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("dump written: app-");
		const [last] = dumps("last");
		expect(last).toMatch(/^app-\d{8}-\d{6}\.dump$/);
		for (const folder of ["daily", "weekly", "monthly"]) {
			expect(dumps(folder)).toHaveLength(1);
			expect(statSync(join(backups, folder, dumps(folder)[0])).ino).toBe(statSync(join(backups, "last", last)).ino);
		}
	});

	it("keeps 7 days, 4 weeks and 3 months, and two days of single dumps", () => {
		for (const folder of ["last", "daily", "weekly", "monthly"]) mkdirSync(join(backups, folder), { recursive: true });
		for (let day = 1; day <= 12; day++) writeFileSync(join(backups, "daily", `app-202001${String(day).padStart(2, "0")}.dump`), "old");
		for (let week = 1; week <= 8; week++) writeFileSync(join(backups, "weekly", `app-20200${week}.dump`), "old");
		for (let month = 1; month <= 6; month++) writeFileSync(join(backups, "monthly", `app-20200${month}.dump`), "old");
		writeFileSync(join(backups, "daily", "other-20200101.dump"), "another database");
		const old = join(backups, "last", "app-20200101-000000.dump");
		writeFileSync(old, "old");
		const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000);
		utimesSync(old, threeDaysAgo, threeDaysAgo);
		writeFileSync(join(backups, "last", "app-20991231-000000.dump"), "recent");
		writeFileSync(join(backups, "last", ".app-20200101-000000.dump.partial"), "left over");

		expect(dump().status).toBe(0);
		expect(dumps("daily").filter((f) => f.startsWith("app-"))).toHaveLength(7);
		expect(dumps("daily")).toContain("other-20200101.dump");
		expect(dumps("daily")).not.toContain("app-20200101.dump");
		expect(dumps("weekly")).toHaveLength(4);
		expect(dumps("monthly")).toHaveLength(3);
		expect(dumps("last")).toHaveLength(2);
		expect(dumps("last")).toContain("app-20991231-000000.dump");
		expect(readdirSync(join(backups, "last")).filter((f) => f.endsWith(".partial"))).toEqual([]);
	});

	it("never deletes another database's dumps", () => {
		for (const folder of ["last", "daily", "weekly", "monthly"]) mkdirSync(join(backups, folder), { recursive: true });
		const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000);
		// Its dumps have failed for three days: the one in last/ is all it has
		for (const name of ["other-20200101-000000.dump", "app-1-20200101-000000.dump", ".other-20200101-000000.dump.partial", "notes.txt"]) {
			writeFileSync(join(backups, "last", name), "another database");
			utimesSync(join(backups, "last", name), threeDaysAgo, threeDaysAgo);
		}
		// "a.b" as a pattern would also match "a-b"
		for (let day = 1; day <= 9; day++) writeFileSync(join(backups, "daily", `a-b-2020010${day}.dump`), "old");
		for (let day = 1; day <= 9; day++) writeFileSync(join(backups, "daily", `app-1-2020010${day}.dump`), "old");

		expect(dump().status).toBe(0);
		expect(dump({ PGDATABASE: "a.b" }).status).toBe(0);
		expect(readdirSync(join(backups, "last"))).toEqual(expect.arrayContaining(["other-20200101-000000.dump", "app-1-20200101-000000.dump", ".other-20200101-000000.dump.partial", "notes.txt"]));
		expect(dumps("daily").filter((f) => f.startsWith("a-b-"))).toHaveLength(9);
		expect(dumps("daily").filter((f) => f.startsWith("app-1-"))).toHaveLength(9);
	});

	it("refuses a database name that would not be a safe file name", () => {
		for (const name of ["a/b", "a b", "a*", "-a", ".a"]) {
			const result = dump({ PGDATABASE: name });
			expect(result.status, name).toBe(2);
			expect(result.stderr).toContain("PGDATABASE may hold");
		}
	});

	it("leaves no dump behind when pg_dump fails", () => {
		const result = dump({ STUB_FAIL: "1" });
		expect(result.status).not.toBe(0);
		expect(dumps("last")).toEqual([]);
		expect(dumps("daily")).toEqual([]);
	});
});
