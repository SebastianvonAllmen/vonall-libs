export { createMailer, type Mail, type MailAttachment, type Mailer, type MailerOptions, type MailLog, type Sender, type SmtpOptions, type Transport } from "#lib/mailer.js";
export { configureMailMessages, m, type MailMessages } from "#lib/messages.js";
export { renderMail } from "#lib/render.js";
export { default as EmailLayout, MAIL_COLORS, type MailColors } from "#lib/templates/EmailLayout.svelte";
export { unindent } from "#lib/plainText.js";
export { smtpSettings, type SmtpCheck, type SmtpSettings, type SmtpVariables } from "#lib/smtpSettings.js";
