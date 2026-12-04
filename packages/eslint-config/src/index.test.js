import { ESLint } from "eslint";
import ts from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { architecture } from "./index.js";

/**
 * The rule ids ESLint reports for a file of an app with the given options.
 * @param {string} filePath
 * @param {string} code
 * @param {import("./index.d.ts").ArchitectureOptions} [options]
 */
async function problems(filePath, code, options) {
	const eslint = new ESLint({
		overrideConfigFile: true,
		overrideConfig: [{ files: ["**/*.ts", "**/*.js"], languageOptions: { parser: ts.parser }, plugins: { "@typescript-eslint": ts.plugin } }, ...architecture(options)],
	});
	const [result] = await eslint.lintText(code, { filePath });
	return result.messages.map((message) => `${message.ruleId}: ${message.message}`);
}

const REMOTE = "src/lib/remote/boat.remote.ts";

describe("a .remote.ts file", () => {
	it("exports guarded functions", async () => {
		const code = `
			import { guardedQuery, guardedCommand } from "$lib/server/guards";
			const helper = () => 1;
			export const getBoat = guardedQuery({}, async () => helper());
			export const getBoats = guardedQuery.batch({}, schema, async () => () => 1);
			export const rename = guardedCommand({}, async () => 1);
			export type Boat = { id: number };
		`;
		expect(await problems(REMOTE, code)).toEqual([]);
	});

	it.each([
		["a plain function", "export function getBoat() { return 1; }"],
		["a constant", "export const LIMIT = 3;"],
		["a call of something else", "export const getBoat = wrap(guardedQuery({}, async () => 1));"],
		["a bare query, even when imported under another name", "import { query as guardedQuery } from '$app/server'; export const getBoat = guardedQuery(async () => 1);"],
		["a named export list", "const getBoat = guardedQuery({}, async () => 1); export { getBoat };"],
		["a default export", "export default guardedQuery({}, async () => 1);"],
		["a re-export", "export * from './other.remote';"],
		["a dynamic import of the bare functions", "const { query: guardedQuery } = await import('$app/server'); export const a = guardedQuery(async () => 1);"],
		["an import assignment", "import kit = require('$app/server'); const guardedQuery = kit.query; export const a = guardedQuery(async () => 1);"],
		["another function imported under a guard's name", "import { query as guardedQuery } from '$lib/server/raw'; export const a = guardedQuery(async () => 1);"],
		["SvelteKit's internal module", "import { query } from '@sveltejs/kit/internal/server'; const q = query;"],
		["a guard made in the file", "const guardedQuery = (g, f) => raw(f); export const a = guardedQuery({}, async () => 1);"],
		["a guard destructured in the file", "const { guardedQuery } = raw; export const a = guardedQuery({}, async () => 1);"],
		["an export filled later", "export let a; a = raw(async () => 1);"],
		["a let", "export let a = guardedQuery({}, async () => 1);"],
		["a member of a guard other than batch", "export const a = guardedQuery.anything({}, async () => 1);"],
		["a computed member of a guard", "export const a = guardedQuery['x']({}, async () => 1);"],
		["a class", "export class A {}"],
		["an enum", "export enum A { B }"],
	])("refuses %s", async (_, code) => {
		expect(await problems(REMOTE, code)).not.toEqual([]);
	});

	it.each(["src/lib/remote/boat.remote.js", "src/lib/remote/boat.remote.svelte.ts", "src/lib/remote.ts", "src/routes/boats/data.remote.ts"])("covers %s, which SvelteKit takes for a remote module too", async (file) => {
		expect(await problems(file, "import { query } from '$app/server'; export const a = query(async () => 1);")).not.toEqual([]);
	});

	it("refuses SvelteKit's own query, which checks nothing", async () => {
		const found = await problems(REMOTE, "import { query } from '$app/server'; const q = query(async () => 1);");
		expect(found).toHaveLength(1);
		expect(found[0]).toContain("guardedQuery, guardedCommand, guardedForm, publicQuery ($lib/server/guards)");
	});

	it("takes a Product's own wrappers, and bare functions where it says so", async () => {
		const options = { remoteExports: ["query", "protectedQuery"], bareRemoteFunctions: true };
		const code = "import { query } from '$app/server'; export const a = query(async () => 1); export const b = protectedQuery(async () => 1);";
		expect(await problems(REMOTE, code, options)).toEqual([]);
		expect(await problems(REMOTE, "export const c = guardedQuery({}, async () => 1);", options)).not.toEqual([]);
	});

	it("still may not query the database", async () => {
		expect(await problems(REMOTE, "import { eq } from 'drizzle-orm'; eq;")).toHaveLength(1);
	});

	it("still may not use the private keyword", async () => {
		expect(await problems(REMOTE, "class A { private x = 1; }")).toHaveLength(1);
	});
});

describe("the database layer", () => {
	const options = { databaseModules: [{ name: "$lib/server/db", importNames: ["db"] }] };

	it("is the only place that queries", async () => {
		const code = "import { eq } from 'drizzle-orm'; import { db } from '$lib/server/db'; eq; db;";
		expect(await problems("src/lib/server/repositories/BoatRepo.ts", code, options)).toEqual([]);
		expect(await problems("src/lib/remote/schema/boat.sql.ts", code, options)).toEqual([]);
		expect(await problems("src/lib/server/db.ts", "import { drizzle } from 'drizzle-orm'; drizzle;", options)).toEqual([]);
		expect(await problems("src/lib/server/service/boat.service.ts", code, options)).toHaveLength(2);
		expect(await problems("src/routes/+page.server.ts", code, options)).toHaveLength(2);
	});

	it("lets everyone import types and the rest of the db module", async () => {
		const code = "import type { InferSelectModel } from 'drizzle-orm'; import { dbController } from '$lib/server/db'; dbController; export type A = InferSelectModel<never>;";
		expect(await problems("src/lib/server/service/boat.service.ts", code, options)).toEqual([]);
	});

	it("leaves tests alone", async () => {
		expect(await problems("src/lib/server/service/boat.service.test.ts", "import { eq } from 'drizzle-orm'; eq;", options)).toEqual([]);
	});
});

describe("server code", () => {
	it("does not call remote functions, in services and in repositories", async () => {
		const code = "import { getBoat } from '$lib/remote/boat.remote'; getBoat;";
		expect(await problems("src/lib/server/service/boat.service.ts", code)).toHaveLength(1);
		expect(await problems("src/lib/server/repositories/BoatRepo.ts", code)).toHaveLength(1);
		expect(await problems("src/lib/server/db.ts", code)).toHaveLength(1);
	});

	it("may import their types; pages and components may call them", async () => {
		expect(await problems("src/lib/server/service/boat.service.ts", "import type { getBoat } from '$lib/remote/boat.remote'; export type A = typeof getBoat;")).toEqual([]);
		expect(await problems("src/routes/boats/page.ts", "import { getBoat } from '$lib/remote/boat.remote'; getBoat;")).toEqual([]);
	});
});

describe("conventions", () => {
	it("wants type over interface, except in app.d.ts", async () => {
		expect(await problems("src/lib/types.ts", "export interface A { a: 1 }")).toHaveLength(1);
		expect(await problems("src/app.d.ts", "declare global { namespace App { interface Locals { a: 1 } } } export {};")).toEqual([]);
	});

	it("wants native private fields", async () => {
		expect(await problems("src/lib/a.ts", "export class A { private x = 1; #y = 2; }")).toHaveLength(1);
	});
});

describe("cross-folder imports", () => {
	it("are off unless an alias is given", async () => {
		const code = "import { a } from '../util/a.js'; a;";
		expect(await problems("src/lib/server/x.ts", code)).toEqual([]);
		const found = await problems("src/lib/server/x.ts", code, { crossFolderAlias: "#lib" });
		expect(found).toHaveLength(1);
		expect(found[0]).toContain("#lib/config.js");
		expect(await problems("src/lib/server/x.ts", "import { a } from './a.js'; a;", { crossFolderAlias: "#lib" })).toEqual([]);
		expect(await problems("src/lib/components/ui/button/index.ts", code, { crossFolderAlias: "#lib" })).toEqual([]);
	});
});

describe("a monorepo of packages", () => {
	it("applies the layers below every package's src", async () => {
		const options = { src: "packages/*/src", databaseLayer: ["lib/server/repositories/**", "lib/schema/**", "lib/server/create.ts"] };
		const code = "import { eq } from 'drizzle-orm'; eq;";
		expect(await problems("packages/auth/src/lib/server/repositories/UserRepo.ts", code, options)).toEqual([]);
		expect(await problems("packages/auth/src/lib/server/create.ts", code, options)).toEqual([]);
		expect(await problems("packages/auth/src/lib/server/service/x.ts", code, options)).toHaveLength(1);
	});
});

describe("options", () => {
	it("refuses a remote export that is no function name", () => {
		expect(() => architecture({ remoteExports: ["a|b"] })).toThrow(/function names/);
	});
});
