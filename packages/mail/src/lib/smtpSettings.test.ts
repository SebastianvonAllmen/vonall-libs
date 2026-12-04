import { describe, expect, it } from "vitest";
import { smtpSettings, type SmtpCheck } from "./smtpSettings";

function valueOf(check: SmtpCheck) {
	if (!check.ok) throw new Error(check.error);
	return check.value;
}
function errorOf(check: SmtpCheck) {
	if (check.ok) throw new Error("no error");
	return check.error;
}

const login = { host: "mail.example.ch", user: "app@example.ch", password: "secret" };

describe("smtpSettings", () => {
	it("takes port 587 with required STARTTLS and the login as sender when nothing else is set", () => {
		expect(valueOf(smtpSettings(login))).toEqual({
			host: "mail.example.ch",
			port: 587,
			secure: false,
			requireTLS: true,
			auth: { user: "app@example.ch", password: "secret" },
			from: "app@example.ch",
		});
	});

	it("uses TLS from the start on port 465", () => {
		expect(valueOf(smtpSettings({ ...login, port: "465" }))).toMatchObject({ port: 465, secure: true, requireTLS: false });
	});

	it("sends from SMTP_FROM when it is set", () => {
		expect(valueOf(smtpSettings({ ...login, from: "noreply@example.ch" })).from).toBe("noreply@example.ch");
	});

	it("treats empty values like missing ones", () => {
		expect(valueOf(smtpSettings({ ...login, port: "", from: " " }))).toMatchObject({ port: 587, from: "app@example.ch" });
	});

	it("names every missing variable, the host too", () => {
		expect(errorOf(smtpSettings({ password: "secret" }))).toBe("not set: SMTP_HOST, SMTP_SENDER");
		expect(errorOf(smtpSettings({}))).toBe("not set: SMTP_HOST, SMTP_SENDER, SMTP_PASSWORD");
	});

	it("sends without a login when only the sender address is given, as a relay by network wants it", () => {
		expect(valueOf(smtpSettings({ host: "smtp.example.ch", from: "app@example.ch", user: "", password: "" }))).toEqual({
			host: "smtp.example.ch",
			port: 587,
			secure: false,
			requireTLS: true,
			auth: null,
			from: "app@example.ch",
		});
	});

	it("wants both halves of a login", () => {
		expect(errorOf(smtpSettings({ host: "smtp.example.ch", from: "a@example.ch", user: "a@example.ch" }))).toBe("not set: SMTP_PASSWORD");
		expect(errorOf(smtpSettings({ host: "smtp.example.ch", from: "a@example.ch", password: "secret" }))).toBe("not set: SMTP_SENDER");
	});

	it("refuses a port that is not one", () => {
		expect(errorOf(smtpSettings({ ...login, port: "smtp" }))).toBe("SMTP_PORT is not a port: smtp");
		expect(smtpSettings({ ...login, port: "70000" }).ok).toBe(false);
	});
});
