---
"@vonall/auth-policies": minor
---

First release: `sessionPolicy` (idle time and longest duration of a login), `twoFactorPolicy` (2FA as a duty, and what
a login without it may reach), `emailProven`/`owesEmailVerification`/`linksProvingAddress`, `parseAdminEmails`,
`isAdminEmail`, `withRole`, `maskEmail`.
`impersonationPolicy` (what an impersonating admin may ask of better-auth) and `authEvents` (logins and account
changes as log entries). `impersonationLog`: how long an impersonation lasts, and its start and end as log entries.
