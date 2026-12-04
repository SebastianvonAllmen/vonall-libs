import { describe, expect, it } from "vitest";
import { IMPERSONATION_SIGN_OUT, IMPERSONATION_STOP, impersonationLog } from "./index.js";

const start = new Date("2026-11-21T10:00:00.000Z");
const during = new Date("2026-11-21T10:20:00.000Z");
const hourLater = new Date("2026-11-21T11:00:00.000Z");
const impersonation = { id: "s1", userId: "user", impersonatedBy: "admin", createdAt: start, expiresAt: hourLater };
const login = { id: "s2", userId: "user", impersonatedBy: null, createdAt: start, expiresAt: hourLater };
// better-auth gave it another day: its hour still counts from the start
const extended = { ...impersonation, expiresAt: new Date("2026-11-22T10:20:00.000Z") };

describe("impersonationLog", () => {
	const log = impersonationLog();

	it("starts with the admin, the user, the session and when it runs out; nothing for a user's own login", () => {
		expect(log.startEntry(impersonation)).toEqual({ event: "impersonation.start", sessionId: "s1", adminId: "admin", userId: "user", expiresAt: "2026-11-21T11:00:00.000Z" });
		expect(log.startEntry(login)).toBeNull();
		expect(log.endEntry(login, IMPERSONATION_SIGN_OUT, during)).toBeNull();
	});

	it("runs out an hour after the start, also when the expiry was moved, earlier when the session expires earlier", () => {
		expect(log.seconds).toBe(3600);
		expect(log.ranOut(impersonation, during)).toBe(false);
		expect(log.ranOut(impersonation, hourLater)).toBe(true);
		expect(log.ranOut(extended, hourLater)).toBe(true);
		expect(log.ranOut({ ...impersonation, expiresAt: during }, during)).toBe(true);
		expect(log.ranOut(login, new Date("2026-11-25T10:00:00.000Z"))).toBe(false);
	});

	it("ends with why: stopped, signed out, or another way", () => {
		expect(log.endEntry(impersonation, IMPERSONATION_STOP, during)).toEqual({ event: "impersonation.end", sessionId: "s1", adminId: "admin", userId: "user", reason: "stopped", endedAt: during.toISOString(), via: IMPERSONATION_STOP });
		expect(log.endEntry(impersonation, IMPERSONATION_SIGN_OUT, during)).toMatchObject({ reason: "signed-out" });
		expect(log.endEntry(impersonation, "/revoke-session", during)).toMatchObject({ reason: "ended", via: "/revoke-session" });
		expect(log.endEntry(impersonation, undefined, during)).not.toHaveProperty("via");
	});

	it("is expired once it ran out, whatever deletes the session later, ended when it ran out", () => {
		const late = new Date("2026-11-21T13:00:00.000Z");
		expect(log.endEntry(extended, IMPERSONATION_STOP, late)).toMatchObject({ reason: "expired", endedAt: hourLater.toISOString(), via: IMPERSONATION_STOP });
	});

	it("takes another duration", () => {
		const short = impersonationLog({ seconds: 600 });
		expect(short.ranOut(impersonation, during)).toBe(true);
		expect(short.startEntry(impersonation)?.expiresAt).toBe("2026-11-21T10:10:00.000Z");
	});
});

describe("an impersonation without readable times", () => {
	it("has run out, and its entries do not throw", () => {
		const log = impersonationLog();
		const session = { id: "s", userId: "u", impersonatedBy: "admin", createdAt: undefined, expiresAt: "garbage" } as never;
		expect(log.ranOut(session)).toBe(true);
		expect(log.ranOut({ id: "s", userId: "u", impersonatedBy: "admin", createdAt: undefined, expiresAt: new Date(Date.now() - 1000) } as never)).toBe(true);
		expect(() => log.startEntry(session)).not.toThrow();
	});
});
