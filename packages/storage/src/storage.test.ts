import { mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HEADER_LENGTH, StorageError, createFileStorage, decrypt, encrypt, isEncrypted, isPdf, parseStorageKey, type FileStorage } from "./index.js";

const KEY = parseStorageKey("00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff");
const OTHER_KEY = parseStorageKey("ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100", 2);
const ID = "4f4f2d6e-7c0c-4a1e-9d7b-3b1c2d3e4f50";
const PDF = Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1");

describe("the encryption", () => {
	it("round-trips a file", () => {
		const encrypted = encrypt(PDF, ID, KEY);
		expect(isEncrypted(encrypted)).toBe(true);
		expect(encrypted.length).toBe(HEADER_LENGTH + PDF.length + 16);
		expect(decrypt(encrypted, ID, [KEY])).toEqual(PDF);
	});

	it("uses a fresh nonce per file", () => {
		expect(encrypt(PDF, ID, KEY).equals(encrypt(PDF, ID, KEY))).toBe(false);
	});

	it("fails when a byte or the tag was changed", () => {
		const body = encrypt(PDF, ID, KEY);
		body[HEADER_LENGTH + 3] ^= 0x01;
		expect(() => decrypt(body, ID, [KEY])).toThrow(/validation/);
		const tag = encrypt(PDF, ID, KEY);
		tag[tag.length - 1] ^= 0x01;
		expect(() => decrypt(tag, ID, [KEY])).toThrow(/validation/);
	});

	it("fails under another file id", () => {
		expect(() => decrypt(encrypt(PDF, ID, KEY), "00000000-0000-4000-8000-000000000000", [KEY])).toThrow(/validation/);
	});

	it("fails with another key of the same id, and finds the key by id", () => {
		const encrypted = encrypt(PDF, ID, KEY);
		expect(() => decrypt(encrypted, ID, [{ ...OTHER_KEY, id: KEY.id }])).toThrow(/validation/);
		expect(() => decrypt(encrypted, ID, [OTHER_KEY])).toThrow(/No storage key with id 1/);
		expect(decrypt(encrypted, ID, [OTHER_KEY, KEY])).toEqual(PDF);
	});

	it("refuses to decrypt plaintext and a truncated file", () => {
		expect(isEncrypted(PDF)).toBe(false);
		expect(isEncrypted(Buffer.alloc(0))).toBe(false);
		expect(() => decrypt(PDF, ID, [KEY])).toThrow(/not encrypted/);
		expect(() => decrypt(encrypt(PDF, ID, KEY).subarray(0, HEADER_LENGTH + 4), ID, [KEY])).toThrow(/truncated/);
	});

	it("keeps another magic apart", () => {
		const encrypted = encrypt(PDF, ID, KEY, "PSE1");
		expect(isEncrypted(encrypted)).toBe(false);
		expect(isEncrypted(encrypted, "PSE1")).toBe(true);
		expect(decrypt(encrypted, ID, [KEY], "PSE1")).toEqual(PDF);
		expect(() => encrypt(PDF, ID, KEY, "TOOLONG")).toThrow(/4 ASCII/);
	});

	it("rejects malformed keys", () => {
		expect(() => parseStorageKey(undefined)).toThrow(/64 hex/);
		expect(() => parseStorageKey("abc", 1, "STORAGE_KEY")).toThrow(/^STORAGE_KEY must be/);
		expect(() => parseStorageKey("a".repeat(64), 256)).toThrow(/0 to 255/);
		expect(parseStorageKey(` ${"a".repeat(64)}\n`).key.length).toBe(32);
	});

	it("recognises a PDF by its first bytes", () => {
		expect(isPdf(PDF)).toBe(true);
		expect(isPdf(Buffer.from("PK\x03\x04"))).toBe(false);
		expect(isPdf(encrypt(PDF, ID, KEY))).toBe(false);
	});
});

describe("the storage", () => {
	let dir: string;
	let storage: FileStorage;

	beforeAll(async () => {
		dir = await mkdtemp(path.join(tmpdir(), "vonall-storage-"));
		storage = createFileStorage({ dir, keys: [KEY], accept: (data) => isPdf(data) || "Only PDF files are allowed", extension: ".pdf" });
	});

	afterAll(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("stores a file encrypted and reads it back", async () => {
		const saved = await storage.save(PDF);
		expect(saved.size).toBe(PDF.length);
		expect(saved.path).toBe(path.join(dir, `${saved.id}.pdf`));
		const onDisk = await readFile(saved.path);
		expect(isEncrypted(onDisk)).toBe(true);
		expect(onDisk.includes(Buffer.from("endobj"))).toBe(false);
		expect(await storage.read(saved.id)).toEqual(PDF);
	});

	it("takes a Uint8Array", async () => {
		const saved = await storage.save(new Uint8Array(PDF));
		expect(await storage.read(saved.id)).toEqual(PDF);
	});

	it("refuses what the content check refuses, and writes nothing", async () => {
		const before = (await readdir(dir)).length;
		const refused = await storage.save(Buffer.from("PK\x03\x04 not a pdf")).catch((error: unknown) => error);
		expect(refused).toBeInstanceOf(StorageError);
		expect(refused).toMatchObject({ code: "refused", message: "Only PDF files are allowed" });
		expect((await readdir(dir)).length).toBe(before);
	});

	it("refuses a file that is too large", async () => {
		const small = createFileStorage({ dir, keys: [KEY], maxBytes: 10 });
		await expect(small.save(PDF)).rejects.toMatchObject({ code: "too-large", message: expect.stringMatching(/too large/) });
	});

	it("refuses an id that is no UUID, so no path leaves the folder", async () => {
		await expect(storage.read("../../etc/passwd")).rejects.toThrow("Invalid file id");
		await expect(storage.remove("x")).rejects.toThrow("Invalid file id");
		expect(() => storage.pathOf(`${ID}/../x`)).toThrow("Invalid file id");
	});

	it("never serves a plaintext file, and encrypts it on the next sweep", async () => {
		const id = "11111111-2222-4333-8444-555555555555";
		await writeFile(path.join(dir, `${id}.pdf`), PDF);
		await expect(storage.read(id)).rejects.toThrow(/not encrypted/);

		expect(await storage.encryptPlaintext()).toBe(1);
		expect(isEncrypted(await readFile(path.join(dir, `${id}.pdf`)))).toBe(true);
		expect(await storage.read(id)).toEqual(PDF);

		// Run again it does nothing, and what is neither encrypted nor accepted is left alone
		await writeFile(path.join(dir, "22222222-2222-4333-8444-555555555555.pdf"), Buffer.from("garbage"));
		expect(await storage.encryptPlaintext()).toBe(0);
		expect((await readdir(dir)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
	});

	it("fails to read a file that was changed on disk", async () => {
		const saved = await storage.save(PDF);
		const onDisk = await readFile(saved.path);
		onDisk[onDisk.length - 20] ^= 0xff;
		await writeFile(saved.path, onDisk);
		await expect(storage.read(saved.id)).rejects.toThrow(/validation/);
	});

	it("fails to read a file that was moved under another id", async () => {
		const saved = await storage.save(PDF);
		const other = "33333333-2222-4333-8444-555555555555";
		await rename(saved.path, storage.pathOf(other));
		await expect(storage.read(other)).rejects.toThrow(/validation/);
	});

	it("reads old files after a key rotation and writes new ones with the new key", async () => {
		const old = await storage.save(PDF);
		const rotated = createFileStorage({ dir, keys: [OTHER_KEY, KEY], extension: ".pdf" });
		expect(await rotated.read(old.id)).toEqual(PDF);
		const fresh = await rotated.save(PDF);
		await expect(storage.read(fresh.id)).rejects.toThrow(/No storage key with id 2/);
		expect(await rotated.read(fresh.id)).toEqual(PDF);
	});

	it("deletes a file", async () => {
		const saved = await storage.save(PDF);
		await storage.remove(saved.id);
		await expect(storage.read(saved.id)).rejects.toMatchObject({ code: "not-found" });
		await expect(storage.remove(saved.id)).rejects.toMatchObject({ code: "not-found", message: "File not found" });
	});

	it("reads its keys only when used, and assertKeys says what is wrong", () => {
		const lazy = createFileStorage({ dir, keys: () => [parseStorageKey(undefined, 1, "STORAGE_KEY")] });
		expect(() => lazy.assertKeys()).toThrow(/^STORAGE_KEY must be/);
		expect(() => createFileStorage({ dir, keys: [] }).assertKeys()).toThrow(/no storage key/);
		const key = Buffer.alloc(32, 1);
		expect(() => createFileStorage({ dir, keys: [{ id: 256, key }] }).assertKeys()).toThrow(/id from 0 to 255/);
		expect(() => createFileStorage({ dir, keys: [{ id: 1, key: Buffer.alloc(16) }] }).assertKeys()).toThrow(/must be 32 bytes/);
		expect(() => createFileStorage({ dir, keys: [{ id: 1, key }, { id: 1, key: Buffer.alloc(32, 2) }] }).assertKeys()).toThrow(/same id/);
		expect(() => createFileStorage({ dir, keys: [KEY], extension: "/../x" })).toThrow(/extension/);
	});
});
