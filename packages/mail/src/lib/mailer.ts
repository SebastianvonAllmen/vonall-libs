import { createTransport } from "nodemailer";
import { m } from "#lib/messages.js";
import { smtpSettings, type SmtpVariables } from "#lib/smtpSettings.js";

/** A file sent along with a mail. */
export type MailAttachment = {
	filename: string;
	content: Buffer | string;
	contentType?: string;
	/** Set for a picture the HTML shows with `<img src="cid:…">`, instead of a file to download. */
	cid?: string;
};

/** One mail to send. `html` is optional (a plain-text mail); `replyTo` lets the recipient answer someone else. */
export type Mail = {
	to: string | string[];
	cc?: string | string[];
	subject: string;
	text: string;
	html?: string;
	replyTo?: string;
	attachments?: MailAttachment[];
};

/**
 * Any SMTP server: the host, and either the login and the password (the sender's address defaults to the login) or
 * neither of them for a relay that accepts mails by where they come from; then `from` must name the sender.
 */
export type SmtpOptions = {
	host: string;
	/** 587 (STARTTLS, the default) or 465 (TLS). */
	port?: number | string;
	user?: string;
	password?: string;
};

/** The sender: an address, `Name <address>`, or the two apart. */
export type Sender = string | { name: string; address: string };

/** What the mailer sends through; nodemailer's transporter satisfies it, and a test passes its own. */
export type Transport = {
	sendMail(mail: Mail & { from: Sender }): Promise<{ messageId?: string }>;
};

/** Where the mailer reports; a Product passes its logger (`@vonall/base`), the default is the console. */
export type MailLog = {
	debug(message: string): void;
	error(message: string, context: Record<string, unknown>, error: unknown): void;
};

export type MailerOptions = {
	/** The SMTP settings from the Product's env; without a host, or with half a login, mail is off. */
	smtp?: Partial<SmtpOptions> | null;
	/** The sender shown in the mails, e.g. `Blueprint <noreply@example.org>`; defaults to the SMTP login. */
	from?: Sender;
	/**
	 * Pictures every mail may show: one is sent along with a mail whose HTML refers to it (`cid:<its cid>`), so a logo
	 * travels inside the mail instead of being fetched from the app, which mail programs often cannot reach.
	 */
	inline?: MailAttachment[];
	/** A ready transport instead of SMTP (tests, another provider's SDK). */
	transport?: Transport;
	log?: MailLog;
};

export type Mailer = {
	/** Whether mails can be sent: without it Einladungen are shared as links, the password reset and the contact form are off. */
	readonly enabled: boolean;
	/** Why mail is off (what is missing or wrong in the SMTP settings), null when it is on. */
	readonly problem: string | null;
	/** Sends the mail; throws when it can't (or when mail is off), so the caller can tell the user. */
	send(mail: Mail): Promise<void>;
};

const consoleLog: MailLog = {
	debug: () => {},
	error: (message, context, error) => console.error(message, context, error),
};

const addressOf = (sender: Sender | undefined) => (typeof sender === "string" ? sender : sender?.address);

/** The Product's one mailer, created in its server wiring from the SMTP env variables and passed to whatever sends mail. */
export function createMailer({ smtp, from, inline = [], transport, log = consoleLog }: MailerOptions): Mailer {
	const variables: SmtpVariables = { host: smtp?.host, port: smtp?.port === undefined ? undefined : String(smtp.port), user: smtp?.user, password: smtp?.password, from: addressOf(from) };
	const settings = smtpSettings(variables);
	const enabled = Boolean(transport) || settings.ok;
	let cached: Transport | null = transport ?? null;
	// A sender given with a name is kept as given; otherwise the address the settings found (the login when no `from`)
	const sender: Sender = from || (settings.ok ? settings.value.from : "");

	function getTransport(): Transport {
		if (cached) return cached;
		if (!settings.ok) throw new Error(`Mail is not set up, ${settings.error}`);
		const { host, port, secure, requireTLS, auth } = settings.value;
		cached = createTransport({ host, port, secure, requireTLS, auth: auth ? { user: auth.user, pass: auth.password } : undefined });
		return cached;
	}

	return {
		enabled,
		problem: enabled || settings.ok ? null : settings.error,
		async send(mail) {
			try {
				const pictures = inline.filter((picture) => picture.cid && mail.html?.includes(`cid:${picture.cid}`));
				const attachments = [...pictures, ...(mail.attachments ?? [])];
				const info = await getTransport().sendMail({ ...mail, ...(attachments.length > 0 ? { attachments } : {}), from: sender });
				log.debug(`Email sent: ${info.messageId ?? "(no id)"}`);
			} catch (error) {
				log.error("Error sending email", { subject: mail.subject }, error);
				throw new Error(m().sendFailed, { cause: error });
			}
		},
	};
}
