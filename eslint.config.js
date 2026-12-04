import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";
import { architecture } from "@vonall/eslint-config";

// Remote functions SvelteKit allows a .remote.ts file to export, plus the login and permission wrappers of @vonall/auth
// (protectedQuery, adminSchemaCommand, …) and the guards of @vonall/guard, which each return a query, command or form.
const REMOTE_EXPORTS = [
	"query", "command", "form", "prerender",
	"protectedQuery", "protectedSchemaQuery", "protectedCommand", "protectedSchemaCommand", "protectedForm",
	"adminQuery", "adminSchemaQuery", "adminCommand", "adminSchemaCommand",
	"guardedQuery", "guardedCommand", "guardedForm", "publicQuery",
];

export default ts.config(
	{
		ignores: ["**/.svelte-kit/", "**/dist/", "**/node_modules/", "tooling/package-template/"],
	},
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// Destructuring a prop just to keep it out of `...rest` is intended
			"@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
		},
	},
	{
		files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
		languageOptions: {
			parserOptions: {
				extraFileExtensions: [".svelte"],
				parser: ts.parser,
			},
		},
	},
	{
		// Mail templates link to absolute external URLs. The base button only forwards its href prop
		files: ["packages/*/src/lib/templates/**/*.svelte", "packages/*/src/lib/components/ui/button/button.svelte"],
		rules: { "svelte/no-navigation-without-resolve": ["error", { ignoreLinks: true }] },
	},
	{
		// The packages' components link to the Product's pages by path (strings through $app/paths' resolve); the
		// packages have no route ids to type them against
		files: ["packages/shell/src/lib/**/*.svelte", "packages/*/src/lib/ui/**/*.svelte"],
		rules: { "svelte/no-navigation-without-resolve": "off" },
	},
	// The layers every package keeps (AGENTS.md): the schema and a package's create…() (which hands the db to
	// better-auth's adapter) query beside the repositories; imports across folders use #lib/…
	...architecture({
		src: "packages/*/src",
		remoteExports: REMOTE_EXPORTS,
		bareRemoteFunctions: true,
		databaseLayer: ["lib/server/repositories/**", "lib/schema/**", "lib/server/create.ts"],
		crossFolderAlias: "#lib",
	}),
);
