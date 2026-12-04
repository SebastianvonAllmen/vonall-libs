import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * The format of an encrypted file (pure functions, no I/O):
 *
 *   magic (4) | format version (1) | key id (1) | nonce (12) | ciphertext | GCM tag (16)
 *
 * AES-256-GCM with the file id as additional authenticated data, so a file cannot be swapped under another id, and
 * any changed byte makes decryption fail: the tag is the validation. The key id allows a second key for rotation
 * without encrypting every file again at once.
 */

export const DEFAULT_MAGIC = "VFS1";
export const FORMAT_VERSION = 1;
const MAGIC_LENGTH = 4;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
export const HEADER_LENGTH = MAGIC_LENGTH + 1 + 1 + NONCE_LENGTH;
const KEY_LENGTH = 32;

export type StorageKey = { id: number; key: Buffer };

/** 32 bytes as 64 hex characters, as `openssl rand -hex 32` prints them. `name` is what the error calls the key. */
export function parseStorageKey(hex: string | undefined, id = 1, name = "The storage key"): StorageKey {
	const trimmed = hex?.trim() ?? "";
	if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
		throw new Error(`${name} must be 32 bytes as 64 hex characters (generate one with \`openssl rand -hex 32\`)`);
	}
	if (!Number.isInteger(id) || id < 0 || id > 255) throw new Error(`${name} needs an id from 0 to 255`);
	return { id, key: Buffer.from(trimmed, "hex") };
}

function magicBytes(magic: string): Buffer {
	const bytes = Buffer.from(magic, "ascii");
	if (bytes.length !== MAGIC_LENGTH || bytes.toString("ascii") !== magic) throw new Error("The magic must be 4 ASCII characters");
	return bytes;
}

/** Whether the bytes start with the header of an encrypted file; the first HEADER_LENGTH bytes suffice. */
export function isEncrypted(data: Buffer, magic = DEFAULT_MAGIC): boolean {
	const bytes = magicBytes(magic);
	return data.length >= HEADER_LENGTH && data.subarray(0, MAGIC_LENGTH).equals(bytes) && data[MAGIC_LENGTH] === FORMAT_VERSION;
}

export function encrypt(plaintext: Buffer, fileId: string, storageKey: StorageKey, magic = DEFAULT_MAGIC): Buffer {
	if (storageKey.key.length !== KEY_LENGTH) throw new Error("The storage key has the wrong length");
	const nonce = randomBytes(NONCE_LENGTH);
	const cipher = createCipheriv("aes-256-gcm", storageKey.key, nonce, { authTagLength: TAG_LENGTH });
	cipher.setAAD(Buffer.from(fileId, "utf8"));
	const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
	const header = Buffer.concat([magicBytes(magic), Buffer.from([FORMAT_VERSION, storageKey.id]), nonce]);
	return Buffer.concat([header, ciphertext, cipher.getAuthTag()]);
}

/** Throws when the data is not an encrypted file, was changed, or belongs to another id or key. */
export function decrypt(data: Buffer, fileId: string, keys: StorageKey[], magic = DEFAULT_MAGIC): Buffer {
	if (!isEncrypted(data, magic)) throw new Error("File is not encrypted (missing header)");
	if (data.length < HEADER_LENGTH + TAG_LENGTH) throw new Error("Encrypted file is truncated");
	const keyId = data[MAGIC_LENGTH + 1];
	const storageKey = keys.find((k) => k.id === keyId);
	if (!storageKey) throw new Error(`No storage key with id ${keyId}`);
	const nonce = data.subarray(MAGIC_LENGTH + 2, HEADER_LENGTH);
	const ciphertext = data.subarray(HEADER_LENGTH, data.length - TAG_LENGTH);
	const tag = data.subarray(data.length - TAG_LENGTH);
	const decipher = createDecipheriv("aes-256-gcm", storageKey.key, nonce, { authTagLength: TAG_LENGTH });
	decipher.setAAD(Buffer.from(fileId, "utf8"));
	decipher.setAuthTag(tag);
	try {
		return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
	} catch {
		throw new Error("File failed validation: it was changed or belongs to another id or key");
	}
}

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");

/** A content check for `accept`: the bytes start like a PDF. */
export function isPdf(data: Buffer): boolean {
	return data.length >= PDF_MAGIC.length && data.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
}
