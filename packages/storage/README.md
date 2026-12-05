# @vonall/storage

Files on disk, encrypted. Each file is written under a new UUID with AES-256-GCM, bound to its id: a file that is
not encrypted, was changed, or was moved under another id is never served. Node only, no dependencies.

## Use

```ts
import { createFileStorage, isPdf, parseStorageKey } from "@vonall/storage";

export const storage = createFileStorage({
	dir: STORAGE_DIR,
	keys: () => [parseStorageKey(STORAGE_KEY, 1, "STORAGE_KEY")], // read at the first use
	accept: (data) => isPdf(data) || "Only PDF files are allowed",
	extension: ".pdf",
});

storage.assertKeys(); // at start: refuse to run without a key

const { id } = await storage.save(bytes); // a Buffer or Uint8Array: new Uint8Array(await file.arrayBuffer())
const content = await storage.read(id);
await storage.remove(id);
```

A file the caller can answer for throws a `StorageError` with a `code`; anything else (a full disk, a changed file, a
missing key) is a plain `Error`:

```ts
try {
	return ok(await storage.save(bytes));
} catch (error) {
	if (error instanceof StorageError && error.code !== "not-found") return err(error.message); // "refused" | "too-large"
	throw error;
}
```

`read` and `remove` throw `code: "not-found"` for an id without a file.

| Option | |
| --- | --- |
| `dir` | the folder; created at the first write |
| `keys` | newest first; a list or a function called at the first use |
| `accept` | the content check; `false` or a message refuses the file before anything is written |
| `maxBytes` | default 25 MB |
| `extension` | default `.bin` |
| `magic` | the first 4 bytes of a file, default `VFS1`; do not change it once files exist |

A key is 32 bytes as 64 hex characters: `openssl rand -hex 32`. With `keys` as a function, a build, a type check or
a test that touches no file needs no key: do not make the variable required where those run, and call `assertKeys()`
where the server starts (SvelteKit: `init` in `hooks.server.ts`), not at import.

## Rotating the key

Put the new key first with a new id, keep the old one: `keys: [newKey /* id 2 */, oldKey /* id 1 */]`. New files
use the new key, old files are read with the key their header names.

## Files from before

`await storage.encryptPlaintext()` at start encrypts in place every file `accept` takes that is not encrypted yet
(stored before encryption, restored from elsewhere). Without `accept` it touches nothing.

## The format

`magic (4) | version (1) | key id (1) | nonce (12) | ciphertext | GCM tag (16)`, the file id as additional
authenticated data. `encrypt(data, id, key, magic?)`, `decrypt(data, id, keys, magic?)` and `isEncrypted(data, magic?)`
are exported for scripts that work on the files directly, with `HEADER_LENGTH` (18) and `DEFAULT_MAGIC`;
`storage.pathOf(id)` is where a file lies (it throws for an id that is no UUID).

## Not in here

Who may read which file: store the id on a row and guard the row (`@vonall/guard`, `@vonall/row-security`).
