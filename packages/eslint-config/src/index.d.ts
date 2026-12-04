import type { Linter } from "eslint";

export type DatabaseModule = {
	/** The module, as it is imported: "drizzle-orm", "$lib/server/db" */
	name: string;
	/** Only these names of it; without, the whole module */
	importNames?: string[];
	/** What to do instead */
	message?: string;
};

export type ArchitectureOptions = {
	/** Where the app's source lives. Default "src"; a monorepo of packages passes "packages/*\/src". */
	src?: string;
	/**
	 * The functions a `.remote.ts` file may export calls of. Default: the guards of `@vonall/guard`
	 * (`guardedQuery`, `guardedCommand`, `guardedForm`, `publicQuery`).
	 */
	remoteExports?: string[];
	/**
	 * Whether a `.remote.ts` file may import SvelteKit's own `query`, `command`, `form` and `prerender`, which check
	 * nothing. Default false. A Product that exports them directly sets true and names them in `remoteExports`.
	 */
	bareRemoteFunctions?: boolean;
	/** Where the guarded functions are imported from, for the message. Default "$lib/server/guards". */
	guardsModule?: string;
	/**
	 * Modules only the database layer may import (types are allowed anywhere). Default: "drizzle-orm". A Product adds
	 * its own db module, e.g. `{ name: "$lib/server/db", importNames: ["db"] }`.
	 */
	databaseModules?: DatabaseModule[];
	/**
	 * The database layer, as globs below `src`. Default: "lib/server/repositories/**", "lib/remote/schema/**",
	 * "lib/server/db.ts".
	 */
	databaseLayer?: string[];
	/** How remote function modules are imported; server code may not. Default: `$lib` and `#lib` paths and `**\/*.remote`. */
	remoteModules?: string[];
	/**
	 * Imports across folders go through this alias with the file extension (e.g. "#lib"); a relative import stays in
	 * its own folder. Default: off.
	 */
	crossFolderAlias?: string | false;
	/** Globs below `src` the cross-folder rule leaves alone (generated components). Default: "lib/components/ui/**". */
	crossFolderIgnores?: string[];
};

/**
 * The rule blocks, to spread at the end of a flat config, after the recommended sets. They set
 * `no-restricted-syntax`, `no-restricted-imports` and `@typescript-eslint/no-restricted-imports`: a later block of the
 * Product that sets one of these for the same files replaces them there (ESLint does not merge a rule's options).
 */
export function architecture(options?: ArchitectureOptions): Linter.Config[];

/** The selector and message that forbid the `private` keyword, for a Product block that sets `no-restricted-syntax` itself. */
export const NATIVE_PRIVATE: { selector: string; message: string };
