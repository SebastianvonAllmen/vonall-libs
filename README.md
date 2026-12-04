# vonall-libs

The Libraries of the [Web App Factory](https://github.com/SebastianvonAllmen/web.app.factory): the parts of every
Product that are the same everywhere, as npm packages, so a fix reaches every Product as a version bump (the Factory's
ADR 0005).

| Package | What it holds |
| --- | --- |
| `@vonall/messages` | `defineMessages({ en, de })`: how every package holds its strings and takes the app's locale. |
| `@vonall/guard` | Guarded remote functions: every query, command and form says who may call it; page-load guards; safe login return paths. |
| `@vonall/base` | Before the first feature: a structured logger, secrets from a file or the environment, retries with backoff, jobs, errors with an id. |
| `@vonall/row-security` | Row-level security in PostgreSQL: a `pg` pool whose connections act as the user of the request, the SQL helpers for the policies, a test that finds unprotected tables. |
| `@vonall/auth-policies` | The rules around a login as pure functions: session lifetime, 2FA as a duty, when an address is proven, admins by address, what an impersonating admin may do, logins as log entries. |
| `@vonall/edu-id` | SWITCH edu-ID as a login for better-auth (`private_key_jwt`), and a person's unique ID at their organisation. |
| `@vonall/storage` | Files on disk, encrypted and bound to their id; key rotation, a content check before anything is written. |
| `@vonall/ci` | What a pipeline checks, as one command: every CI step locally, release notes from the changelog, accepted vulnerabilities that expire; pipeline templates. |
| `@vonall/deploy-kit` | A server that deploys the newest reviewed release tag by itself; database dumps with rotation, encrypted backup, restore, and a test that really restores. |
| `@vonall/ui` | Not on npm: a registry of UI pieces for shadcn-svelte projects, copied in with its CLI (autosave for forms, a password field). |
| `@vonall/eslint-config` | The layers as lint rules: `.remote.ts` files export only guarded functions, queries live in repositories. |
| `@vonall/mail` | Mail over any SMTP server (nodemailer): a `Mailer`, the builder, the mail layout. Off without an SMTP host. |
| `@vonall/auth` | better-auth with the hooks, the `protected…`/`admin…` helpers, Einladungen, Konto, the auth pages and the settings tabs; Admin as an option. |
| `@vonall/mcp` | The MCP endpoint with tools and prompts, OAuth for agents, the consent page, the Agents tab. |
| `@vonall/shell` | The app shell behind login: sidebar, mobile header and tabs, breadcrumbs. |

Every package exposes one `create…()` with explicit options, carries its UI strings in English and German, exports the
Drizzle tables it owns (the Product keeps the migrations) and ships its own copies of the shadcn-svelte components it
uses, styled by the Product's tokens.

Working on it: `AGENTS.md`. Releases: changesets, published by the release workflow on merge to `main`.
