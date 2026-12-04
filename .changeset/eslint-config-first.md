---
"@vonall/eslint-config": minor
---

New package: `architecture()` returns the flat-config blocks that keep a SvelteKit app's layers: `.remote.ts` files export only guarded remote functions, the database is queried in repositories, server code does not call remote functions.
