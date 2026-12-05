# @vonall/mail

Mail for a Web App Factory Product over **any SMTP server** (nodemailer): a `Mailer` the Product creates once from its
env variables and passes to whatever sends mail (auth, the contact form), the `EmailLayout` frame for HTML mails and
`renderMail` to render a template on the server. Without an SMTP host the mailer is off (`enabled` is false) and
`send` throws, so callers hide what needs mail.

```ts
// src/lib/server/mail.ts of a Product
import { createMailer, configureMailMessages } from "@vonall/mail";
import { SMTP_FROM, SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_SENDER } from "$app/env/private";

configureMailMessages({ locale: "de" });
export const mailer = createMailer({
	smtp: { host: SMTP_HOST, port: Number(SMTP_PORT || 587), user: SMTP_SENDER, password: SMTP_PASSWORD },
	from: SMTP_FROM || undefined,
});

await mailer.send({ to, subject, text, html: renderMail(MyTemplate, { link, appName, appLink }) });
```

A template is a Svelte component around `EmailLayout` (`title`, `link`, `buttonLabel`, `appName`, `appLink`, content
as children). Strings the layout owns ("Or use this link:", "Open <app>") come in English and German;
`configureMailMessages({ locale, overrides })` picks them. Tests pass a `transport` instead of SMTP.

| Need | How |
| --- | --- |
| A relay that takes mails by network, without a login | `smtp: { host }` and `from`; no `user`, no `password` |
| A sender with a name | `from: { name: "Blueprint", address: "noreply@example.org" }` |
| A file with the mail | `send({ …, attachments: [{ filename, content, contentType }] })` |
| A logo that shows everywhere | `createMailer({ inline: [{ filename, content, contentType, cid: "logo@app" }] })` and `<img src="cid:logo@app">` in the template: the picture is sent along only with mails that show it |
| The app's colours in the mail | `<EmailLayout colors={{ primary: "#697d90" }}>`: any of `MAIL_COLORS` (`primary`, `primaryForeground`, `background`, `cardBackground`, `text`, `mutedText`, `border`), as hex: mail clients know no CSS variables |
| A logo above the title | `{#snippet header()}<img src="cid:logo@app" alt="…" width="130">{/snippet}` inside `EmailLayout` |
| Another footer than the app's name and link | `{#snippet footer(colors)}…{/snippet}`: it replaces both and gets the colours for its own links |
| Why mail is off | `mailer.problem`, e.g. `"not set: SMTP_HOST, SMTP_PASSWORD"` |
| Plain text written in an indented template literal | `unindent(text)` |

`smtpSettings(vars)` is the check behind `enabled`, for a status page: port 465 means TLS from the first byte, every
other port requires STARTTLS, and half a login is an error.
