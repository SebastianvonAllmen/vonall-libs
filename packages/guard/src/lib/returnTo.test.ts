import { describe, expect, it } from "vitest";
import { createReturnTo } from "./returnTo";

const { safeReturnPath, withReturnTo, loginPath, loginPathFromReferer } = createReturnTo({ home: "/home" });

describe("safeReturnPath", () => {
	it("keeps a page of the app", () => {
		expect(safeReturnPath("/contract/sign/8")).toBe("/contract/sign/8");
	});

	it("goes home for anything else", () => {
		for (const raw of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/auth/login", "/api/auth/x"]) {
			expect(safeReturnPath(raw)).toBe("/home");
		}
	});

	it("goes home for what a browser would read as another site", () => {
		for (const raw of ["/\t/evil.example", "/\n/evil.example", "/\t\\evil.example", "/\r//evil.example", "/\t/auth/login"]) {
			expect(safeReturnPath(raw)).toBe("/home");
		}
	});

	it("goes home for a path that becomes another site once its dots are resolved", () => {
		for (const raw of ["/.//evil.example/x", "/..//evil.example", "/%2e//evil.example", "/a/..//evil.example"]) {
			expect(safeReturnPath(raw)).toBe("/home");
		}
	});

	it("keeps the query and the anchor of a page of the app", () => {
		expect(safeReturnPath("/contract/view/3?tab=x#top")).toBe("/contract/view/3?tab=x#top");
	});
});

describe("safeReturnPath, encoded", () => {
	it("goes home for a refused path written with encoded characters, and for the bare prefix", () => {
		const { safeReturnPath } = createReturnTo();
		for (const raw of ["/%61pi/auth/sign-out", "/%61uth/login", "/auth", "/api", "/%2Fevil.example", "/%5Cevil.example", "/%E0%A4%A"]) {
			expect(safeReturnPath(raw), raw).toBe("/");
		}
		expect(safeReturnPath("/authors/7")).toBe("/authors/7");
		expect(safeReturnPath("/caf%C3%A9?q=%2Fauth%2F")).toBe("/caf%C3%A9?q=%2Fauth%2F");
	});
});

describe("loginPath", () => {
	it("returns to the page that asked for the login", () => {
		expect(loginPath({ pathname: "/contract/sign/8", search: "" })).toBe("/auth/login?redirectTo=%2Fcontract%2Fsign%2F8");
	});

	it("adds nothing for home", () => {
		expect(loginPath({ pathname: "/home", search: "" })).toBe("/auth/login");
	});

	it("joins an existing query", () => {
		expect(withReturnTo("/auth/login?error=x", "/home/settings")).toBe("/auth/login?error=x&redirectTo=%2Fhome%2Fsettings");
	});
});

describe("loginPathFromReferer", () => {
	const origin = "https://app.example";

	it("comes back to the page whose login ran out", () => {
		expect(loginPathFromReferer(`${origin}/contract/sign/2?x=1`, origin)).toBe("/auth/login?redirectTo=%2Fcontract%2Fsign%2F2%3Fx%3D1");
	});

	it("takes no page of another site, and none without a Referer", () => {
		expect(loginPathFromReferer("https://evil.example/contract/sign/2", origin)).toBe("/auth/login");
		expect(loginPathFromReferer(null, origin)).toBe("/auth/login");
		expect(loginPathFromReferer("not a url", origin)).toBe("/auth/login");
	});
});

describe("createReturnTo", () => {
	it("takes the Product's own paths", () => {
		const own = createReturnTo({ home: "/", login: "/login", param: "next", refuse: ["/login"] });
		expect(own.loginPath({ pathname: "/boats/3", search: "?a=1" })).toBe("/login?next=%2Fboats%2F3%3Fa%3D1");
		expect(own.safeReturnPath("/login")).toBe("/");
		expect(own.safeReturnPath("/auth/x")).toBe("/auth/x");
	});
});
