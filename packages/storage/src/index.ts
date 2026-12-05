/**
 * Files on disk, encrypted. Every file is written as `<dir>/<uuid><extension>`, encrypted with AES-256-GCM and bound
 * to its id; a file that is not encrypted, was changed or was moved under another id is never served.
 */
import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_MAGIC, HEADER_LENGTH, decrypt, encrypt, isEncrypted, type StorageKey } from "./encryption.js";

export { decrypt, encrypt, isEncrypted, isPdf, parseStorageKey, DEFAULT_MAGIC, HEADER_LENGTH, type StorageKey } from "./encryption.js";

/**
 * What a caller can answer for: a file that was refused, or one that is not there. Everything else `save`, `read`
 * and `remove` throw is a plain Error: a full disk, a file that was changed, a missing key.
 */
export class StorageError extends Error {
	constructor(
		/** "refused": the content check said no. "too-large": more than `maxBytes`. "not-found": no file with this id */
		readonly code: "refused" | "too-large" | "not-found",
		message: string,
	) {
		super(message);
		this.name = "StorageError";
	}
}

export type FileStorageOptions = {
	/** The folder the files live in; created at the first write. */
	dir: string;
	/**
	 * The keys, newest first: new files are written with the first, files are read with the key their header names.
	 * A function is called at the first use, so a build or a test that touches no file needs no key.
	 */
	keys: StorageKey[] | (() => StorageKey[]);
	/** What a file must be: return false, or a message, to refuse it before anything is written (`isPdf`). */
	accept?: (data: Buffer) => boolean | string;
	/** The largest file in bytes. Default 25 MB. */
	maxBytes?: number;
	/** The ending of the file names. Default ".bin". */
	extension?: string;
	/** The first 4 bytes of an encrypted file. Default "VFS1"; changing it later orphans the files written before. */
	magic?: string;
};

export type StoredFile = {
	id: string;
	/** The absolute path on the server; the bytes there are encrypted */
	path: string;
	/** The size of the content, not of the encrypted file */
	size: number;
};

export type FileStorage = {
	/** Writes the bytes encrypted under a new id. */
	save(data: Uint8Array): Promise<StoredFile>;
	/** The content of a file. Throws when it is missing, not encrypted, changed or under another id. */
	read(id: string): Promise<Buffer>;
	/** Deletes a file. Throws "File not found" when there is none. */
	remove(id: string): Promise<void>;
	/** The path a file has or would have. Throws on an id that is no UUID, so no id reaches outside the folder. */
	pathOf(id: string): string;
	/** Reads the keys now and throws when they are missing or malformed: call it at start to refuse to run without. */
	assertKeys(): void;
	/**
	 * Encrypts every file of the folder that `accept` takes and that is not encrypted yet, in place (temp file, then
	 * rename). For files stored before encryption or restored from elsewhere. Run again, it does nothing. Returns the
	 * number of files encrypted; what is neither encrypted nor accepted is left for a human to look at.
	 */
	encryptPlaintext(): Promise<number>;
};

const FILE_ID = /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/;
const EXTENSION = /^\.[a-z0-9]{1,10}$/;

export function createFileStorage(options: FileStorageOptions): FileStorage {
	const dir = path.resolve(options.dir);
	const { accept, maxBytes = 25 * 1024 * 1024, extension = ".bin", magic = DEFAULT_MAGIC } = options;
	if (!EXTENSION.test(extension)) throw new Error(`@vonall/storage: extension must look like ".pdf", got "${extension}"`);

	let loaded: StorageKey[] | undefined;
	function keys(): StorageKey[] {
		if (loaded) return loaded;
		const given = typeof options.keys === "function" ? options.keys() : options.keys;
		if (given.length === 0) throw new Error("@vonall/storage: no storage key");
		// What would only fail at the first save, or make files of one key unreadable, fails here
		for (const { id, key } of given) {
			if (!Number.isInteger(id) || id < 0 || id > 255) throw new Error(`@vonall/storage: a storage key needs an id from 0 to 255, got ${id}`);
			if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error(`@vonall/storage: the storage key ${id} must be 32 bytes`);
		}
		if (new Set(given.map(({ id }) => id)).size !== given.length) throw new Error("@vonall/storage: two storage keys have the same id");
		loaded = given;
		return loaded;
	}

	function pathOf(id: string): string {
		if (!FILE_ID.test(id)) throw new Error("Invalid file id");
		return path.join(dir, `${id}${extension}`);
	}

	function refusal(data: Buffer): string | null {
		const verdict = accept ? accept(data) : true;
		if (verdict === true) return null;
		return typeof verdict === "string" ? verdict : "This kind of file is not allowed";
	}

	async function startsEncrypted(target: string): Promise<boolean> {
		const handle = await open(target, "r");
		try {
			const head = Buffer.alloc(HEADER_LENGTH);
			const { bytesRead } = await handle.read(head, 0, HEADER_LENGTH, 0);
			return isEncrypted(head.subarray(0, bytesRead), magic);
		} finally {
			await handle.close();
		}
	}

	return {
		pathOf,
		assertKeys: () => void keys(),

		async save(input) {
			const data = Buffer.isBuffer(input) ? input : Buffer.from(input);
			if (data.byteLength > maxBytes) throw new StorageError("too-large", `File too large (more than ${Math.floor(maxBytes / 1024 / 1024)} MB)`);
			const refused = refusal(data);
			if (refused) throw new StorageError("refused", refused);

			const id = randomUUID();
			const target = pathOf(id);
			const encrypted = encrypt(data, id, keys()[0], magic);
			await mkdir(dir, { recursive: true });
			// Under another name first: a file with its final name is always whole
			await writeFile(`${target}.partial`, encrypted);
			await rename(`${target}.partial`, target);
			return { id, path: target, size: data.byteLength };
		},

		// A file without the header is an error, never served as is
		async read(id) {
			const target = pathOf(id);
			let data: Buffer;
			try {
				data = await readFile(target);
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new StorageError("not-found", "File not found");
				throw error;
			}
			return decrypt(data, id, keys(), magic);
		},

		async remove(id) {
			const target = pathOf(id);
			try {
				await unlink(target);
			} catch {
				throw new StorageError("not-found", "File not found");
			}
		},

		async encryptPlaintext() {
			const key = keys()[0];
			let entries: string[];
			try {
				entries = await readdir(dir);
			} catch {
				return 0; // no folder yet: nothing stored
			}
			let count = 0;
			for (const entry of entries) {
				if (!entry.endsWith(extension)) continue;
				const id = entry.slice(0, -extension.length);
				if (!FILE_ID.test(id)) continue;
				const target = path.join(dir, entry);
				if (await startsEncrypted(target)) continue;
				const plaintext = await readFile(target);
				// Without a content check nothing tells a plaintext file from a damaged one: left alone
				if (!accept || refusal(plaintext)) continue;
				const temp = `${target}.${randomUUID()}.tmp`;
				await writeFile(temp, encrypt(plaintext, id, key, magic));
				await rename(temp, target);
				count++;
			}
			return count;
		},
	};
}
