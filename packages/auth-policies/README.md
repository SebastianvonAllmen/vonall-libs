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
