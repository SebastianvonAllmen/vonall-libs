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
| `@vonall/auth-policies` | The rules around a login as pure functions: session lifetime, 2FA as a duty, when an address is proven, admins by address, who gives and takes which role, a mail link that sets an access up, what an impersonating admin may do, logins as log entries. |
| `@vonall/edu-id` | SWITCH edu-ID as a login for better-auth (`private_key_jwt`), and a person's unique ID at their organisation. |
| `@vonall/storage` | Files on disk, encrypted and bound to their id; key rotation, a content check before anything is written. |
| `@vonall/ci` | What a pipeline checks, as one command: every CI step locally, release notes from the changelog, accepted vulnerabilities that expire; pipeline templates. |
| `@vonall/deploy-kit` | A server that deploys the newest reviewed release tag by itself; database dumps with rotation, encrypted backup, restore, and a test that really restores. |
| `@vonall/ui` | Not on npm: a registry of UI pieces for shadcn-svelte projects, copied in with its CLI (login form, 2FA, sessions, linked accounts, impersonation banner, autosave for forms, a password field). |
| `@vonall/eslint-config` | The layers as lint rules: `.remote.ts` files export only guarded functions, queries live in repositories. |
| `@vonall/mail` | Mail over any SMTP server (nodemailer): a `Mailer`, the builder, the mail layout. Off without an SMTP host. |
| `@vonall/auth` | better-auth with the hooks, the `protected…`/`admin…` helpers, Einladungen, Konto, the auth pages and the settings tabs; Admin as an option. |
| `@vonall/mcp` | The MCP endpoint with tools and prompts, OAuth for agents, the consent page, the Agents tab. |
| `@vonall/shell` | The app shell behind login: sidebar, mobile header and tabs, breadcrumbs. |

Every package exposes one `create…()` with explicit options, carries its UI strings in English and German, exports the
Drizzle tables it owns (the Product keeps the migrations) and ships its own copies of the shadcn-svelte components it
uses, styled by the Product's tokens.

## For coding agents

- **Using a package:** its README is its whole documentation and ships with it. In a project read
  `node_modules/@vonall/<name>/README.md`: it matches the installed version, the one on GitHub may be newer. Types are
  in `dist/`; `CHANGELOG.md` beside it says what a version bump changes.
- **Finding one:** [`llms.txt`](llms.txt) lists every package by what it is for, with a link to its README.
- **A fix** to a package is made here and reaches a project as a version bump, never as an edit in `node_modules`.
- **Changing the libraries:** `AGENTS.md`.

| I need to | Package |
| --- | --- |
| Say who may call a remote function or open a page (signed in, a permission, an admin, a rule per call); a safe return path after login | `@vonall/guard` |
| Make PostgreSQL itself keep a user to their rows (row-level security), with Drizzle or plain pg; the app's own restricted database login | `@vonall/row-security` |
| Store uploaded files encrypted on disk; rotate the key; refuse a file by its content | `@vonall/storage` |
| Accounts with better-auth: sign-up modes, invitations, the account pages and settings tabs, admin, as one wired package | `@vonall/auth` |
| The rules around a login as pure functions, for an app that wires better-auth itself: session lifetime, 2FA as a duty, admins by address, who gives and takes a role, a mail link that sets up the access of an account made for someone, impersonation limits, login log entries | `@vonall/auth-policies` |
| SWITCH edu-ID as a login provider for better-auth | `@vonall/edu-id` |
| Send mail over SMTP; an HTML mail layout rendered from Svelte | `@vonall/mail` |
| Give AI assistants an MCP endpoint with tools, prompts and OAuth consent | `@vonall/mcp` |
| The app shell behind login: sidebar, mobile tabs, breadcrumbs | `@vonall/shell` |
| Copy UI pieces into a shadcn-svelte project: login form, 2FA, sessions, linked accounts, members and their roles, impersonation banner, autosave forms, password field (a registry, not on npm) | `@vonall/ui` |
| A structured logger, secrets from a file or the environment, fetch with retries, jobs that run once, errors with an id | `@vonall/base` |
| Hold a package's UI strings in English and German and take the app's locale | `@vonall/messages` |
| Enforce the layers by lint: remote files export only guarded functions, queries live in repositories | `@vonall/eslint-config` |
| Run every CI step locally, release notes from the changelog, accepted vulnerabilities that expire; pipeline templates | `@vonall/ci` |
| A server that deploys the newest reviewed release tag by itself; database dumps, encrypted backup, restore and a restore test | `@vonall/deploy-kit` |

Working on it: `AGENTS.md`. Releases: changesets, published by the release workflow on merge to `main`.
