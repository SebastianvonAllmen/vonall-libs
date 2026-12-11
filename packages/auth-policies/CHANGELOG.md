# @vonall/auth-policies

## 0.3.0

### Minor Changes

- [#51](https://github.com/SebastianvonAllmen/vonall-libs/pull/51) [`511dde9`](https://github.com/SebastianvonAllmen/vonall-libs/commit/511dde9cab3e82a78d6ec5609f524fa2cd28a2d7) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `secondFactorPolicy`: a second factor for privileged roles only (TOTP, the provider's MFA, or an exempt provider), `adminLoginChange`: an admin changed somebody else's password or 2FA; edu-ID: `eduIdMfaParams()` requires the 2-step login for one login, `eduIdUsedMfa(idToken)` checks it

## 0.2.1

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.2.0

### Minor Changes

- [#43](https://github.com/SebastianvonAllmen/vonall-libs/pull/43) [`38976b7`](https://github.com/SebastianvonAllmen/vonall-libs/commit/38976b7fff98e5601d484bc754d0616c06805f6b) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `accessLinks(ports)`: the link in a mail to someone whose account was made for them. Following it proves the address and sets the access up with a new password, a provider login (an invited account without a login of its own is merged into the account the login reached) or the password they already have; `state` says what its page shows. `resetPasswordTokens` reads better-auth's token for setting a password.

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`25d8142`](https://github.com/SebastianvonAllmen/vonall-libs/commit/25d8142c04725f2af46d54e870aca298446b34f0) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `rolePolicy({ grantable })`: who may give and take which role, of a user or of an organization's member (giving and taking are two permissions, a protected role such as owner is left alone, a role the app no longer lists can still be taken away), with `offered` for what the UI shows and `roleNames` to read better-auth's `user.role` or `member.role`. guard: the README shows `access` for an app without roles, with roles on the user, and with roles in an organization.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`465d44e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/465d44ee7fb7841f03540286161d4f262527274b) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `sessionPolicy` (idle time and longest duration of a login), `twoFactorPolicy` (2FA as a duty, and what
  a login without it may reach), `emailProven`/`owesEmailVerification`/`linksProvingAddress`, `parseAdminEmails`,
  `isAdminEmail`, `withRole`, `maskEmail`.
  `impersonationPolicy` (what an impersonating admin may ask of better-auth) and `authEvents` (logins and account
  changes as log entries). `impersonationLog`: how long an impersonation lasts, and its start and end as log entries.
