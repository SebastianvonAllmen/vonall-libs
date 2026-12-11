# @vonall/auth-policies

The rules around a login as functions without a dependency. Nothing here reads a request, a database or the
environment: the app's hooks and its better-auth options ask these and act on the answer, and where a rule must
read or write (the access link), the app hands it the functions that do.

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
page it claims to come from. `owes({ hasPassword, twoFactorEnabled })` says whether 2FA is this user's duty at all,
`loginsLeft(loginsWithoutTwoFactor)` how many more logins without it they get: for the reminder on the page.

## A second factor for privileged roles

Only some roles need a second factor at every login; everybody else logs in as before. It counts the app's TOTP, the
identity provider's multi-factor login (edu-ID: `eduIdUsedMfa` of `@vonall/edu-id`) and logins through exempt providers.

```ts
import { secondFactorPolicy } from "@vonall/auth-policies";

const secondFactor = secondFactorPolicy({
	privilegedRoles: ["owner", "admin"],
	exemptProviders: ["google"], // the provider answers for the account
	pagePath: "/auth/second-factor",
	alsoPages: ["/auth/two-factor-setup"],
});

// when a session is created: keep it on the session
session.secondFactor = secondFactor.ofLogin({ path: ctx.path, providerId, idpMfa, replaces: caller?.secondFactor });

// on every request: the roles as they are now, so a role granted later counts at once
if (secondFactor.required({ roles, isPlatformAdmin, secondFactor: session.secondFactor, impersonating })) {
	const verdict = secondFactor.whileRequired(request.method, url.pathname, isRemoteRequest);
	// "allow": its pages, a provider login and its callback, the 2FA setup, the session, logging out
}
```

`adminLoginChange({ path, callerUserId, impersonatedBy, body })` says whether a successful better-auth call was an
admin changing somebody else's password or 2FA (during an impersonation, or through the admin endpoints): whom to tell.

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

## A link that sets an access up

For an account that was made for someone: named by address as a signer, a reviewer, a guest. The mail to them
carries a link; following it proves the address and sets the access up, in one of three ways. Until then the account
is nobody's: somebody else may have signed up with the address before the mail went out.

```ts
import { accessLinks, resetPasswordTokens } from "@vonall/auth-policies";

export const links = accessLinks({
	// better-auth's token for setting a password: the mail's link is the one `requestPasswordReset` makes
	...resetPasswordTokens(() => auth.$context),
	account: (userId) => userRepo.accessOf(userId), // { email, emailVerified, logins: ["credential", "google"] } | null
	confirmEmail: (userId) => userRepo.setEmailVerified(userId),
	removeLogin: (userId) => userRepo.removePasswordTwoFactorAndSessions(userId),
	passwordMatches: async (userId, password) => verifyPassword({ hash: await userRepo.passwordHash(userId), password }),
	merge: (invitedId, intoId) => userRepo.mergeInto(invitedId, intoId), // the app's rows of the invited account move
	sendLink: (userId) => inviteMail.sendAgain(userId),
});
```

Every port acts as the app itself (with `@vonall/row-security`: inside `runAsSystem`): nobody is signed in yet.

| The page of the link | |
| --- | --- |
| `state(token, forUserId?)` in its `load` | `"setup"` (show the three ways; `hasPassword` says whether the third is one), `"done"` (go to the login or the target), `"expired"` (offer a fresh link; `emailHint` is masked) |
| A new password | better-auth's own `resetPassword({ token, newPassword })`, which uses the token up. In its `emailAndPassword.onPasswordReset`: for a user whose address was not proven, mark it proven and remove the second factor (whoever set it was not proven either); `revokeSessionsOnPasswordReset: true` |
| A provider login | `claimForProviderLogin(token)`, keep the token in an httpOnly cookie, start the login; on the page it comes back to: `finishProviderLogin(token, locals.user.id)` |
| The password they have | `confirmWithOwnPassword(token, password)` gives the address to sign in with |
| "Send a new link" | `resend(userId)`; answer the same whatever it returns |

A provider login may reach another account than the invited one (another address at the provider): the invited
account, which by then has no login of its own, is merged into it. One that has a login is never merged.
Put `forUserId` into the mail's link beside the token (`?for=<id>`), so a link that ran out can still offer a fresh
one. Without `resetPasswordTokens`, `userOfToken` and `useUpToken` are any one-time token of the app's own.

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
log.runsOutAt(session); // that moment, as a Date
```

## Logins and account changes for the log

```ts
const entryOf = authEvents({ changes: { "/organization/update-member-role": "auth.role.changed" } });

// in better-auth's `hooks.after`
const entry = entryOf({ path: ctx.path, callerUserId, newSession, status, code, location, ip });
if (entry) logger.info("Auth event", entry); // { event: "auth.login", outcome: "failed", reason: "INVALID_EMAIL_OR_PASSWORD", … }
```

Succeeded or failed, with the user's id, never the email. Options: `logins` and `changes` name more endpoints by
path, `skip(call, outcome)` leaves a call to another log (a started impersonation has its own). `appAuthEntry` writes a change the app makes itself;
`clientAddress(xForwardedFor)` reads the address the one reverse proxy in front saw.
