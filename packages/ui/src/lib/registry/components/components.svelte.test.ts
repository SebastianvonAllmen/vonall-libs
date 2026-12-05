import { createRawSnippet, flushSync, mount, unmount, type Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ImpersonationBanner from "./impersonation-banner.svelte";
import LinkedAccounts from "./linked-accounts.svelte";
import MembersTable from "./members-table.svelte";
import LoginForm, { de as loginDe } from "./login-form.svelte";
import ProviderButtons from "./provider-buttons.svelte";
import SessionsList, { browserOf, deviceOf, systemOf } from "./sessions-list.svelte";
import TwoFactorCard, { secretOf } from "./two-factor-card.svelte";
import TwoFactorVerifyForm from "./two-factor-verify-form.svelte";

let mounted: Record<string, unknown>[] = [];
afterEach(() => {
	for (const component of mounted) unmount(component);
	mounted = [];
	document.body.innerHTML = "";
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test knows its component's props
function render(component: Component<any>, props: Record<string, unknown>): HTMLElement {
	const target = document.createElement("div");
	document.body.append(target);
	mounted.push(mount(component, { target, props }));
	flushSync();
	return target;
}

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
function type(root: HTMLElement, selector: string, value: string) {
	const input = root.querySelector(selector) as HTMLInputElement;
	input.value = value;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	flushSync();
}
async function submit(root: HTMLElement) {
	(root.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
	// The callbacks are async: let them settle
	await new Promise((resolve) => setTimeout(resolve, 0));
	flushSync();
}
async function click(element: HTMLElement) {
	element.click();
	await new Promise((resolve) => setTimeout(resolve, 0));
	flushSync();
}
const alert = (root: HTMLElement) => root.querySelector("[role=alert]")?.textContent?.trim();

describe("provider-buttons", () => {
	const providers = [
		{ id: "edu", label: "Continue with edu-ID" },
		{ id: "google", label: "Continue with Google" },
	];

	it("shows the primary providers, and the others behind Show more", async () => {
		const onSelect = vi.fn();
		const root = render(ProviderButtons, { providers, primary: 1, onSelect });
		expect(button(root, "Continue with Google")).toBeUndefined();
		await click(button(root, "Show more"));
		expect(button(root, "Show more")).toBeUndefined();
		await click(button(root, "Continue with Google"));
		expect(onSelect).toHaveBeenCalledWith("google");
	});

	it("shows all without a limit, and no Show more", () => {
		const root = render(ProviderButtons, { providers, onSelect: vi.fn() });
		expect(root.querySelectorAll("button")).toHaveLength(2);
	});
});

describe("two-factor-verify-form", () => {
	it("checks a 6-digit code before it asks, shows what was refused, and goes on when it was right", async () => {
		const verify = vi.fn<(code: { kind: string; code: string }) => Promise<string | undefined>>(async () => "Wrong code");
		const onSuccess = vi.fn();
		const root = render(TwoFactorVerifyForm, { verify, onSuccess, onCancel: vi.fn() });
		type(root, "#two-factor-totp", "12");
		await submit(root);
		expect(verify).not.toHaveBeenCalled();
		expect(alert(root)).toBe("Enter a 6-digit code.");

		type(root, "#two-factor-totp", "123456");
		await submit(root);
		expect(verify).toHaveBeenCalledWith({ kind: "totp", code: "123456" });
		expect(alert(root)).toBe("Wrong code");
		expect(onSuccess).not.toHaveBeenCalled();

		verify.mockResolvedValue(undefined);
		await submit(root);
		expect(onSuccess).toHaveBeenCalledOnce();
	});

	it("takes a backup code instead, and says something of its own when the call throws", async () => {
		const verify = vi.fn(async () => {
			throw new Error("TypeError: fetch failed at …");
		});
		const root = render(TwoFactorVerifyForm, { verify, onSuccess: vi.fn(), onCancel: vi.fn() });
		await click(button(root, "Lost your phone? Use a backup code"));
		type(root, "#two-factor-backup", " abcde-fghij ");
		await submit(root);
		expect(verify).toHaveBeenCalledWith({ kind: "backup", code: "abcde-fghij" });
		expect(alert(root)).toBe("The code could not be checked.");
	});
});

describe("login-form", () => {
	it("signs in and goes on", async () => {
		const signIn = vi.fn(async () => undefined);
		const onSuccess = vi.fn();
		const root = render(LoginForm, { signIn, onSuccess });
		type(root, "#login-email", "ada@example.com");
		type(root, "#login-password", "secret");
		await submit(root);
		expect(signIn).toHaveBeenCalledWith({ email: "ada@example.com", password: "secret" });
		expect(onSuccess).toHaveBeenCalledOnce();
	});

	it("shows the error of a sign-in, and the page's own error until the next try", async () => {
		const signIn = vi.fn(async () => ({ error: "Email or password is wrong." }));
		const onSuccess = vi.fn();
		const root = render(LoginForm, { signIn, onSuccess, error: "The provider login failed." });
		expect(alert(root)).toBe("The provider login failed.");
		await submit(root);
		expect(alert(root)).toBe("Email or password is wrong.");
		expect(onSuccess).not.toHaveBeenCalled();
	});

	it("asks for the second factor before it goes on", async () => {
		const onSuccess = vi.fn();
		const verifyTwoFactor = vi.fn(async () => undefined);
		const root = render(LoginForm, { signIn: async () => ({ twoFactor: true }), onSuccess, verifyTwoFactor });
		await submit(root);
		expect(onSuccess).not.toHaveBeenCalled();
		type(root, "#two-factor-totp", "123456");
		await submit(root);
		expect(verifyTwoFactor).toHaveBeenCalledWith({ kind: "totp", code: "123456" });
		expect(onSuccess).toHaveBeenCalledOnce();
	});

	it("mails a reset link, and offers none without the callback", async () => {
		expect(button(render(LoginForm, { signIn: vi.fn(), onSuccess: vi.fn() }), "Forgot password?")).toBeUndefined();

		const requestPasswordReset = vi.fn(async () => undefined);
		const root = render(LoginForm, { signIn: vi.fn(), onSuccess: vi.fn(), requestPasswordReset });
		type(root, "#login-email", "ada@example.com");
		await click(button(root, "Forgot password?"));
		// The address typed for the login is already there
		expect((root.querySelector("#login-reset-email") as HTMLInputElement).value).toBe("ada@example.com");
		await submit(root);
		expect(requestPasswordReset).toHaveBeenCalledWith("ada@example.com");
		expect(root.querySelector("[role=status]")?.textContent).toContain("If an account with this address exists");
	});

	it("keeps email and password behind the providers while passwordOpen is false, never without providers", () => {
		const providers = createRawSnippet(() => ({ render: () => "<p>providers</p>" }));
		const behind = render(LoginForm, { signIn: vi.fn(), onSuccess: vi.fn(), passwordOpen: false, providers });
		expect(behind.querySelector("#login-email")).toBeNull();
		const alone = render(LoginForm, { signIn: vi.fn(), onSuccess: vi.fn(), passwordOpen: false });
		expect(alone.querySelector("#login-email")).not.toBeNull();
	});

	it("speaks German in both steps with its German labels", async () => {
		const root = render(LoginForm, { signIn: async () => ({ twoFactor: true }), onSuccess: vi.fn(), verifyTwoFactor: vi.fn(), labels: loginDe });
		expect(root.textContent).toContain("Anmelden");
		expect(root.querySelector("button[aria-label='Passwort anzeigen']")).not.toBeNull();
		await submit(root);
		expect(root.textContent).toContain("Zwei-Faktor-Authentifizierung");
	});

	it("drops the page's error in the forgot-password step, which the keyboard reaches", async () => {
		const root = render(LoginForm, { signIn: vi.fn(), onSuccess: vi.fn(), requestPasswordReset: vi.fn(), error: "The provider login failed." });
		expect(button(root, "Forgot password?").tabIndex).toBe(0);
		await click(button(root, "Forgot password?"));
		expect(alert(root)).toBeUndefined();
	});
});

describe("two-factor-card", () => {
	const totpURI = "otpauth://totp/App:ada@example.com?secret=JBSWY3DPEHPK3PXP&issuer=App";

	it("reads the key out of the URI", () => {
		expect(secretOf(totpURI)).toBe("JBSWY3DPEHPK3PXP");
		expect(secretOf("garbage")).toBe("");
	});

	it("sets 2FA up: password, QR code with key and all backup codes, a first code", async () => {
		const enable = vi.fn(async () => ({ totpURI, backupCodes: ["aaaaa-bbbbb", "ccccc-ddddd", "eeeee-fffff", "ggggg-hhhhh"] }));
		const confirm = vi.fn(async () => undefined);
		const onChanged = vi.fn();
		const root = render(TwoFactorCard, { enabled: false, enable, confirm, disable: vi.fn(), onChanged });
		await submit(root);
		expect(enable).not.toHaveBeenCalled();
		expect(alert(root)).toBe("Enter your password.");

		type(root, "#two-factor-enable-password", "secret");
		await submit(root);
		expect(enable).toHaveBeenCalledWith("secret");
		expect(root.querySelector("svg[role=img] path")?.getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
		expect(root.textContent).toContain("JBSWY3DPEHPK3PXP");
		for (const code of ["aaaaa-bbbbb", "ggggg-hhhhh"]) expect(root.textContent).toContain(code);

		type(root, "#two-factor-setup-code", "654321");
		await submit(root);
		expect(confirm).toHaveBeenCalledWith("654321");
		expect(onChanged).toHaveBeenCalledWith(true);
	});

	it("shows what starting the setup refused", async () => {
		const root = render(TwoFactorCard, { enabled: false, enable: async () => ({ error: "Wrong password" }), confirm: vi.fn(), disable: vi.fn(), onChanged: vi.fn() });
		type(root, "#two-factor-enable-password", "nope");
		await submit(root);
		expect(alert(root)).toBe("Wrong password");
		expect(root.querySelector("svg[role=img]")).toBeNull();
	});

	it("switches 2FA off with the password", async () => {
		const disable = vi.fn(async () => undefined);
		const onChanged = vi.fn();
		const root = render(TwoFactorCard, { enabled: true, enable: vi.fn(), confirm: vi.fn(), disable, onChanged });
		await click(button(root, "Switch off 2FA"));
		type(root, "#two-factor-disable-password", "secret");
		await submit(root);
		expect(disable).toHaveBeenCalledWith("secret");
		expect(onChanged).toHaveBeenCalledWith(false);
	});
});

describe("sessions-list", () => {
	const firefoxOnLinux = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
	const edgeOnWindows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
	const safariOnIphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
	const chromeOnAndroid = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

	it("names the browser, the system and the kind of device", () => {
		expect([browserOf(firefoxOnLinux), systemOf(firefoxOnLinux), deviceOf(firefoxOnLinux)]).toEqual(["Firefox", "Linux", "computer"]);
		expect([browserOf(edgeOnWindows), systemOf(edgeOnWindows), deviceOf(edgeOnWindows)]).toEqual(["Edge", "Windows", "computer"]);
		expect([browserOf(safariOnIphone), systemOf(safariOnIphone), deviceOf(safariOnIphone)]).toEqual(["Safari", "iOS", "phone"]);
		expect([browserOf(chromeOnAndroid), systemOf(chromeOnAndroid), deviceOf(chromeOnAndroid)]).toEqual(["Chrome", "Android", "phone"]);
		expect([browserOf(null), systemOf(undefined), deviceOf("")]).toEqual([null, null, "computer"]);
	});

	it("ends another session, never this one, and shows what was refused", async () => {
		const revoke = vi.fn<(id: string) => Promise<string | undefined>>(async () => undefined);
		const revokeOthers = vi.fn(async () => "Not allowed while impersonating");
		const sessions = [
			{ id: "a", current: true, userAgent: firefoxOnLinux, lastActive: "2026-12-01T10:00:00Z" },
			{ id: "b", userAgent: safariOnIphone, ipAddress: "203.0.113.7", lastActive: "garbage" },
		];
		const root = render(SessionsList, { sessions, revoke, revokeOthers, locale: "de-CH" });
		expect(root.textContent).toContain("This device");
		expect(root.textContent).toContain("203.0.113.7");
		const end = root.querySelectorAll<HTMLButtonElement>("button[aria-label='End this session']");
		expect(end).toHaveLength(1);
		await click(end[0]);
		expect(revoke).toHaveBeenCalledWith("b");

		await click(button(root, "End all others"));
		expect(alert(root)).toBe("Not allowed while impersonating");
	});

	it("says so when there is none, and offers no End all others for a single session", () => {
		expect(render(SessionsList, { sessions: [], revoke: vi.fn() }).textContent).toContain("No active sessions.");
		const single = render(SessionsList, { sessions: [{ id: "a", current: true }], revoke: vi.fn(), revokeOthers: vi.fn() });
		expect(button(single, "End all others")).toBeUndefined();
	});
});

describe("linked-accounts", () => {
	const providers = [
		{ id: "github", name: "GitHub" },
		{ id: "google", name: "Google" },
	];

	it("links what is not linked and unlinks what is", async () => {
		const link = vi.fn(async () => undefined);
		const unlink = vi.fn(async () => "Could not unlink");
		const root = render(LinkedAccounts, { providers, linked: [{ providerId: "github", id: "account-1" }], hasPassword: true, link, unlink });
		await click(button(root, "Link"));
		expect(link).toHaveBeenCalledWith("google");
		await click(button(root, "Unlink"));
		expect(unlink).toHaveBeenCalledWith({ providerId: "github", id: "account-1" });
		expect(alert(root)).toBe("Could not unlink");
	});

	it("keeps the only login of an account without a password", () => {
		const github = { providerId: "github", id: "account-1" };
		const root = render(LinkedAccounts, { providers, linked: [github], link: vi.fn(), unlink: vi.fn() });
		expect(button(root, "Unlink").disabled).toBe(true);
		expect(root.textContent).toContain("Your only way to sign in");
		const two = render(LinkedAccounts, { providers, linked: [github, { providerId: "google", id: "account-2" }], link: vi.fn(), unlink: vi.fn() });
		expect(button(two, "Unlink").disabled).toBe(false);
	});
});

describe("impersonation-banner", () => {
	it("names the user and ends the impersonation; the button comes back when that failed", async () => {
		const stop = vi.fn<() => Promise<boolean>>(async () => false);
		const root = render(ImpersonationBanner, { user: { name: "Ada Lovelace", email: "ada@example.com" }, stop });
		expect(root.textContent).toContain("Ada Lovelace");
		expect(root.textContent).toContain("(ada@example.com)");
		await click(button(root, "Stop"));
		expect(stop).toHaveBeenCalledOnce();
		expect(button(root, "Stop").disabled).toBe(false);

		stop.mockResolvedValue(true);
		await click(button(root, "Stop"));
		expect(button(root, "Stop").disabled).toBe(true);
	});

	it("does not repeat an address that is the name", () => {
		const root = render(ImpersonationBanner, { user: { name: "ada@example.com", email: "ada@example.com" }, stop: vi.fn() });
		expect(root.textContent).not.toContain("(ada@example.com)");
	});
});

describe("members-table", () => {
	const members = [
		{ id: "m1", name: "Ada Lovelace", email: "ada@example.com", roles: ["owner"], self: true },
		{ id: "m2", name: "Grace Hopper", email: "grace@example.com", roles: ["viewer"] },
	];
	const offered = (member: { roles: string[] }) => (member.roles.includes("owner") ? [] : ["editor", "viewer"]);

	it("offers the roles that may be toggled, and shows the others as text", async () => {
		const toggle = vi.fn(async () => "Not allowed");
		const root = render(MembersTable, { members, toggle, offered, roleLabels: { editor: "Editor" } });
		// The owner's role is no button
		expect(root.querySelectorAll("button")).toHaveLength(2);
		const give = root.querySelector<HTMLButtonElement>("button[aria-label='Give Grace Hopper the role Editor']")!;
		expect(give.getAttribute("aria-pressed")).toBe("false");
		expect(root.querySelector("button[aria-label='Take the role viewer from Grace Hopper']")?.getAttribute("aria-pressed")).toBe("true");
		await click(give);
		expect(toggle).toHaveBeenCalledWith(members[1], "editor");
		expect(alert(root)).toBe("Not allowed");
	});

	it("removes a member where that is offered", async () => {
		const remove = vi.fn(async () => undefined);
		const root = render(MembersTable, { members, toggle: vi.fn(), offered: () => [], remove, removable: (member: { self?: boolean }) => !member.self });
		const buttons = root.querySelectorAll<HTMLButtonElement>("button");
		expect(buttons).toHaveLength(1);
		await click(buttons[0]);
		expect(remove).toHaveBeenCalledWith(members[1]);
	});

	it("says so when there is nobody", () => {
		expect(render(MembersTable, { members: [], toggle: vi.fn(), offered: () => [] }).textContent).toContain("No members.");
	});
});
