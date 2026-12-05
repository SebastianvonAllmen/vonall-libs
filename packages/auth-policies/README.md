# @vonall/auth-policies

The rules around a login as pure functions. Nothing here reads a request, a database or the environment: the app's
hooks and its better-auth options ask these and act on the answer. No dependencies.

## How long a login lasts

```ts
import { sessionPolicy } from "@vonall/auth-policies";

const session = sessionPolicy(); // a day without a request, three days at most

betterAuth({ session: { expiresIn: session.idleSeconds(SESSION_EXPIRE_DAYS), updateAge: session.refreshSeconds } });

// hooks: end a login that reached its longest duration
if (session.outlived(locals.session.loginAt)) { /* sign out */ }
```

## A second factor as a duty

```ts
import { twoFactorPolicy } from "@vonall/auth-policies";

const twoFactor = twoFactorPolicy({ setupPath: "/auth/two-factor-setup" }); // one login without 2FA

if (twoFactor.required({ hasPassword, twoFactorEnabled, loginsWithoutTwoFactor })) {
	const verdict = twoFactor.whileRequired(request.method, url.pathname, isRemoteRequest);
	// "allow": the setup page and what it needs; "redirect": to setupPath; "refuse": 403
}
```

A user who only logs in through a provider is never asked. A remote function call is never let through, whatever
page it claims to come from.

## Whose address is proven

| | |
| --- | --- |
| `owesEmailVerification({ hasPassword, emailVerified })` | a password and an unconfirmed address |
| `emailProven(…)` | the opposite: ask it before an address grants anything |
| `linksProvingAddress(paths)` | whether a request follows a mailed link (and is no remote function) |
| `parseAdminEmails(ADMIN_EMAILS)`, `isAdminEmail(list, email)` | admins by address; combine with `emailProven` |
| `withRole(roles, role)` | better-auth's comma-separated roles with one added |
| `maskEmail(email)` | `a***@example.ch` |

A password sign-up with an admin's address proves nothing: grant the role once `emailProven` holds.

## Who gives and takes which role

For an app with roles, wherever they hang: on the user (better-auth's `admin` plugin, `user.role`) or on the
membership in an organization (its `organization` plugin, `member.role`). The roles and what they permit stay the
app's own (`createAccessControl`, `ac.newRole`); this is the rule around changing them. An app without roles needs
none of it: see "No roles, roles on the user, roles in an organization" in `@vonall/guard`.

```ts
import { rolePolicy } from "@vonall/auth-policies";

// owner is set where the organization is set up: never given or taken here, and an owner is not changed at all
export const roles = rolePolicy({ grantable: ["admin", "editor", "viewer"] });
// roles on the user, nothing protected: rolePolicy({ grantable: ["admin", "editor"], protectedRoles: [] })
```

```ts
// One command gives the role when the person lacks it and takes it when they hold it. Here: roles in an organization
export const toggleRole = guardedCommand(
	{ permission: [{ userRoles: ["assign"] }, { userRoles: ["revoke"] }] }, // one of the two gets in; toggle() asks for the right one
	z.object({ memberId: z.string(), role: z.string() }),
	async ({ memberId, role }, access) => {
		const member = await memberRepo.inOrganization(memberId, access.organizationId); // of the active organization, never another
		if (!member) return forbidden({ refused: "check", check: "memberOfOrganization" });
		const may = { assign: access.can({ userRoles: ["assign"] }), revoke: access.can({ userRoles: ["revoke"] }) };
		const result = roles.toggle({ current: member.role, role, may });
		if ("refused" in result) return forbidden({ refused: "check", check: result.refused });
		await auth.api.updateMemberRole({ body: { memberId, role: result.roles, organizationId: member.organizationId }, headers: getRequestEvent().request.headers });
		// roles on the user instead: auth.api.setRole({ body: { userId, role: result.roles }, headers })
	},
);
```

| | |
| --- | --- |
| `toggle({ current, role, may })` | `{ roles, change }` to save, or `{ refused, change }`: `"protected"`, `"not-allowed"` (the permission of this direction is missing), `"not-grantable"` |
| `offered({ current, may })` | the roles someone may toggle on this person: what the UI shows as buttons (`members-table` of the `@vonall/ui` registry) |
| `roleNames(role)` | better-auth's comma-separated `user.role` or `member.role`, or a list, as trimmed names without doubles |

A role a person holds can always be taken away, also one the app no longer lists; only a grantable one is given.
`protectedRoles` (default `["owner"]`) names the roles the app does not touch. Giving and taking are two permissions,
so someone may add people to a role without being able to remove them from it. A person may end up with no role.

Not in here: organizations themselves, invitations and the active organization are better-auth's; the tables are its
`user`, `organization`, `member` and `invitation`.

## What an impersonating admin may do

```ts
// A prefix lets everything below it through, so take off what support must not do
const allowed = impersonationPolicy({ alsoAllowedPrefixes: ["/organization/"], refused: ["/organization/delete"] });
// in better-auth's `hooks.before`: refuse when the session is an impersonation and !allowed(ctx.path)
```

An allowlist: support may change the password, 2FA, linked logins and sessions; the email, another login, provider
tokens and the admin endpoints are refused, and so is every endpoint nobody listed.

## An impersonation in the log

```ts
const log = impersonationLog(); // an hour; give better-auth's `impersonationSessionDuration` `log.seconds`

log.startEntry(session); // { event: "impersonation.start", sessionId, adminId, userId, expiresAt }, null for a login
log.endEntry(session, ctx.path); // reason: "stopped" | "signed-out" | "expired" | "ended"
log.ranOut(session); // true an hour after its start, even when better-auth moved the session's expiry
```

## Logins and account changes for the log

```ts
const entryOf = authEvents({ changes: { "/organization/update-member-role": "auth.role.changed" } });

// in better-auth's `hooks.after`
const entry = entryOf({ path: ctx.path, callerUserId, newSession, status, code, location, ip });
if (entry) logger.info("Auth event", entry); // { event: "auth.login", outcome: "failed", reason: "INVALID_EMAIL_OR_PASSWORD", … }
```

Succeeded or failed, with the user's id, never the email. `appAuthEntry` writes a change the app makes itself;
`clientAddress(xForwardedFor)` reads the address the one reverse proxy in front saw.
