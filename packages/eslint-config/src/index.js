/**
 * The architecture of a SvelteKit app as ESLint rules, so nobody (and no agent) can leave it by accident:
 *
 * - a `.remote.ts` file exports nothing but guarded remote functions, so every one says who may call it
 * - the database is queried in the database layer (repositories, schema, the db module) only
 * - server code calls repositories and services, never remote functions
 * - optionally, imports across folders go through an alias
 *
 * ESLint replaces a rule's options when a later block sets the same rule for the same file, so the blocks below
 * repeat what they must keep. That is the part three hand-written copies of this config each had to get right.
 */

/** @typedef {import("./index.d.ts").ArchitectureOptions} ArchitectureOptions */

export const NATIVE_PRIVATE = {
	selector: "PropertyDefinition[accessibility='private'], MethodDefinition[accessibility='private'], TSParameterProperty[accessibility='private']",
	message: "Use a native #private field instead of the `private` keyword.",
};

const GUARDS = ["guardedQuery", "guardedCommand", "guardedForm", "publicQuery"];
const BARE = ["query", "command", "form", "prerender"];

/**
 * @param {ArchitectureOptions} [options]
 * @returns {import("eslint").Linter.Config[]}
 */
export function architecture(options = {}) {
	const {
		src = "src",
		remoteExports = GUARDS,
		bareRemoteFunctions = false,
		guardsModule = "$lib/server/guards",
		databaseModules = [],
		databaseLayer = ["lib/server/repositories/**", "lib/remote/schema/**", "lib/server/db.ts"],
		remoteModules = ["$lib/remote/*.remote", "$lib/remote/*.remote.js", "#lib/remote/*.remote", "#lib/remote/*.remote.js", "**/*.remote", "**/*.remote.js"],
		crossFolderAlias = false,
		crossFolderIgnores = ["lib/components/ui/**"],
	} = options;

	for (const name of remoteExports) {
		if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new Error(`@vonall/eslint-config: remoteExports takes function names, got "${name}"`);
	}

	const below = (/** @type {string} */ glob) => `${src}/${glob}`;
	const layer = databaseLayer.map(below);
	const serverRoot = below("lib/server/");
	const names = remoteExports.join(", ");

	const dbPaths = [
		{ name: "drizzle-orm", allowTypeImports: true, message: "Query the database in a repository; services call the repository." },
		...databaseModules.map((module) => ({ message: "Queries belong in a repository; services call the repository.", ...module })),
	];
	const remoteImports = {
		group: remoteModules,
		allowTypeImports: true,
		message: "Server code calls repositories and services, not remote functions: their login check fails outside a logged-in request (e.g. while signing in).",
	};
	const unguarded = {
		name: "$app/server",
		importNames: BARE,
		message: `Use ${remoteExports.filter((name) => !BARE.includes(name)).join(", ") || "the guarded functions"} (${guardsModule}): they require a signed-in user and a guard.`,
	};
	const internal = { name: "@sveltejs/kit/internal/server", message: unguarded.message };
	const sameName = `${names} must be the imported functions themselves: no other function under one of these names, and none made in the file.`;
	const exportsOnly = `A .remote.ts file may only export calls of ${names}. Keep helpers unexported or move them to a module.`;
	const allowed = `/^(${remoteExports.join("|")})$/`;

	/** @type {import("eslint").Linter.Config[]} */
	const blocks = [
		{
			name: "vonall/conventions",
			rules: {
				// Domain types are declared with `type`
				"@typescript-eslint/consistent-type-definitions": ["error", "type"],
				"no-restricted-syntax": ["error", NATIVE_PRIVATE],
			},
		},
		{
			// SvelteKit's App namespace (Locals, Error, …) is extended by declaration merging, which needs interfaces
			name: "vonall/app-namespace",
			files: [below("app.d.ts")],
			rules: { "@typescript-eslint/consistent-type-definitions": "off" },
		},
		{
			// Types may be imported anywhere
			name: "vonall/database-layer",
			files: [below("**/*.ts"), below("**/*.svelte")],
			ignores: [...layer, "**/*.test.ts"],
			rules: { "@typescript-eslint/no-restricted-imports": ["error", { paths: dbPaths }] },
		},
		{
			// Replaces the block above for server code, so it repeats the database paths
			name: "vonall/server-calls-no-remote-functions",
			files: [below("lib/server/**/*.ts")],
			ignores: [...layer.filter((glob) => glob.startsWith(serverRoot)), "**/*.test.ts"],
			rules: { "@typescript-eslint/no-restricted-imports": ["error", { paths: dbPaths, patterns: [remoteImports] }] },
		},
	];

	const serverLayer = layer.filter((glob) => glob.startsWith(serverRoot)).map((glob) => (glob.endsWith("/**") ? `${glob}/*.ts` : glob));
	if (serverLayer.length > 0) {
		blocks.push({
			name: "vonall/database-layer-calls-no-remote-functions",
			files: serverLayer,
			ignores: ["**/*.test.ts"],
			rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [remoteImports] }] },
		});
	}

	if (crossFolderAlias) {
		blocks.push({
			// A relative import stays inside its own folder; stylesheets and tests reaching their helpers are left alone
			name: "vonall/cross-folder-imports",
			files: [below("**/*.ts"), below("**/*.svelte")],
			ignores: [...crossFolderIgnores.map(below), "**/*.test.ts"],
			rules: {
				"no-restricted-imports": [
					"error",
					{ patterns: [{ regex: "^\\.\\./(?!.*\\.css$)", message: `Import across folders with ${crossFolderAlias}/… and the file extension, e.g. ${crossFolderAlias}/config.js.` }] },
				],
			},
		});
	}

	blocks.push({
		// SvelteKit only lets a .remote.ts file export remote functions; anything else fails at build
		name: "vonall/remote-files",
		// Every name SvelteKit takes for a remote module (its pattern is /[/.]remote\.[^/]+$/), not only .remote.ts
		files: ["**/*.remote.*", "**/remote.*"],
		rules: {
			// Replaces the database blocks above for these files, so it repeats the database paths
			"@typescript-eslint/no-restricted-imports": ["error", { paths: bareRemoteFunctions ? dbPaths : [...dbPaths, unguarded, internal] }],
			// Replaces the conventions block, so it repeats NATIVE_PRIVATE
			"no-restricted-syntax": [
				"error",
				NATIVE_PRIVATE,
				{ selector: "ExportNamedDeclaration > FunctionDeclaration", message: exportsOnly },
				// `export { a }`, `export default` and `export * from` would slip past the selectors around them
				{ selector: "ExportNamedDeclaration[declaration=null][exportKind!='type']", message: exportsOnly },
				{ selector: "ExportDefaultDeclaration", message: exportsOnly },
				{ selector: "ExportAllDeclaration", message: exportsOnly },
				{ selector: "ExportNamedDeclaration > :matches(ClassDeclaration, TSEnumDeclaration, TSModuleDeclaration)", message: exportsOnly },
				{ selector: "TSExportAssignment", message: exportsOnly },
				// `export let a;` is filled later, with anything
				{ selector: "ExportNamedDeclaration > VariableDeclaration[kind!='const']", message: exportsOnly },
				{ selector: "ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[init=null]", message: exportsOnly },
				{
					selector: `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > .init:not(CallExpression[callee.name=${allowed}]):not(CallExpression[callee.type='MemberExpression'][callee.computed=false][callee.object.name=${allowed}][callee.property.name='batch'])`,
					message: exportsOnly,
				},
				// The rule goes by the name, so the name must be the real one: not another function imported under it,
				// and nothing the file makes itself
				...remoteExports.map((name) => ({ selector: `ImportSpecifier[local.name='${name}'][imported.name!='${name}']`, message: sameName })),
				{ selector: `:matches(VariableDeclarator, FunctionDeclaration, ClassDeclaration, TSImportEqualsDeclaration)[id.name=${allowed}]`, message: sameName },
				{ selector: `ObjectPattern > Property[value.name=${allowed}], ObjectPattern > Property[value.left.name=${allowed}], ImportDefaultSpecifier[local.name=${allowed}], ImportNamespaceSpecifier[local.name=${allowed}]`, message: sameName },
				...(bareRemoteFunctions ? [] : [{ selector: "ImportExpression[source.value='$app/server'], TSImportEqualsDeclaration[moduleReference.expression.value='$app/server']", message: unguarded.message }]),
			],
		},
	});

	return blocks;
}
