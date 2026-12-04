# @vonall/auth-policies

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`465d44e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/465d44ee7fb7841f03540286161d4f262527274b) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `sessionPolicy` (idle time and longest duration of a login), `twoFactorPolicy` (2FA as a duty, and what
  a login without it may reach), `emailProven`/`owesEmailVerification`/`linksProvingAddress`, `parseAdminEmails`,
  `isAdminEmail`, `withRole`, `maskEmail`.
  `impersonationPolicy` (what an impersonating admin may ask of better-auth) and `authEvents` (logins and account
  changes as log entries). `impersonationLog`: how long an impersonation lasts, and its start and end as log entries.
