// The mail server as the environment names it, checked. Pure.

export type SmtpSettings = {
	host: string;
	port: number;
	/** TLS from the first byte (port 465); every other port upgrades with STARTTLS */
	secure: boolean;
	/** STARTTLS is required: a server that does not offer it gets no mail, rather than one in plain text */
	requireTLS: boolean;
	/** The login, null for a relay that accepts mails by where they come from */
	auth: { user: string; password: string } | null;
	/** The address the mails come from */
	from: string;
};

/** The values as they come from the environment: SMTP_HOST, SMTP_PORT, SMTP_SENDER, SMTP_PASSWORD, SMTP_FROM. */
export type SmtpVariables = {
	host?: string;
	port?: string;
	user?: string;
	password?: string;
	from?: string;
};

export type SmtpCheck = { ok: true; value: SmtpSettings } | { ok: false; error: string };

const DEFAULT_PORT = 587;

/**
 * The mail server from the environment: SMTP_HOST, SMTP_PORT (587 when empty), SMTP_SENDER and SMTP_PASSWORD to log
 * in, SMTP_FROM as the sender address (SMTP_SENDER when empty). Without SMTP_SENDER and SMTP_PASSWORD but with
 * SMTP_FROM, mails are sent without logging in. Fails with what is missing or wrong, by variable name.
 */
export function smtpSettings(vars: SmtpVariables): SmtpCheck {
	const host = vars.host?.trim();
	const user = vars.user?.trim();
	const password = vars.password;
	const from = vars.from?.trim();
	const withoutLogin = !user && !password && !!from;
	const missing = [!host && "SMTP_HOST", !user && !withoutLogin && "SMTP_SENDER", !password && !withoutLogin && "SMTP_PASSWORD"].filter(
		(name): name is string => typeof name === "string",
	);
	if (!host || missing.length > 0) return { ok: false, error: `not set: ${missing.join(", ")}` };

	const portText = vars.port?.trim();
	const port = portText ? Number(portText) : DEFAULT_PORT;
	if (!Number.isInteger(port) || port < 1 || port > 65_535) return { ok: false, error: `SMTP_PORT is not a port: ${portText}` };

	const auth = user && password ? { user, password } : null;
	const secure = port === 465;
	return { ok: true, value: { host, port, secure, requireTLS: !secure, auth, from: from || user || "" } };
}
