# @vonall/eslint-config

The architecture of a SvelteKit app as ESLint rules, so nobody and no agent leaves it by accident:

| Rule | Why |
| --- | --- |
| A remote module (`*.remote.*`, `remote.*`) exports only calls of the guarded functions | Every remote function says who may call it. `export function`, `export { a }`, `export default`, `export *`, classes and constants are refused, and so is another function under a guard's name. The rule goes by names: it cannot tell what a module other than yours exports as `guardedQuery`. |
| A `.remote.ts` file may not import SvelteKit's own `query`, `command`, `form`, `prerender` | They check nothing. |
| Only the database layer imports `drizzle-orm` and the db module | Queries live in repositories. Types may be imported anywhere. |
| Server code does not import `*.remote` modules | Their login check fails outside a logged-in request (sign-in hooks, jobs). |
| `type` over `interface`, `#private` over `private` | One way to write each. `src/app.d.ts` is exempt. |
| Imports across folders use an alias (optional) | A relative import stays in its own folder. |

## Use

```js
// eslint.config.js
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import ts from "typescript-eslint";
import { architecture } from "@vonall/eslint-config";

export default ts.config(
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	// … the Product's own blocks …
	...architecture({
		databaseModules: [{ name: "$lib/server/db", importNames: ["db"] }],
	}),
);
```

Put `...architecture()` last. It sets `no-restricted-syntax`, `no-restricted-imports` and
`@typescript-eslint/no-restricted-imports`. ESLint does not merge a rule's options: a later block that sets one of
these for the same files replaces the rule there. If a Product needs its own `no-restricted-syntax` entries, it
repeats `NATIVE_PRIVATE` (exported) in that block.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `src` | `"src"` | Where the source lives; a monorepo passes `"packages/*/src"` |
| `remoteExports` | the guards of `@vonall/guard` | Function names a `.remote.ts` file may export calls of (`guardedQuery.batch` counts as `guardedQuery`) |
| `bareRemoteFunctions` | `false` | `true` allows importing SvelteKit's own `query`, `command`, `form`, `prerender` |
| `guardsModule` | `"$lib/server/guards"` | Named in the message that refuses a bare function |
| `databaseModules` | `[]` | Modules besides `drizzle-orm` that only the database layer imports |
| `databaseLayer` | repositories, `lib/remote/schema/**`, `lib/server/db.ts` | Globs below `src` that may query |
| `remoteModules` | `$lib`, `#lib` and relative `*.remote` paths | How remote modules are imported |
| `crossFolderAlias` | `false` | e.g. `"#lib"`: turns the cross-folder rule on |
| `crossFolderIgnores` | `["lib/components/ui/**"]` | Globs below `src` that rule leaves alone |

Test files (`*.test.ts`) are exempt from the import rules.
