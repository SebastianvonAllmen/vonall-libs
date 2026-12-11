# @vonall/edu-id

## 0.2.0

### Minor Changes

- [#51](https://github.com/SebastianvonAllmen/vonall-libs/pull/51) [`511dde9`](https://github.com/SebastianvonAllmen/vonall-libs/commit/511dde9cab3e82a78d6ec5609f524fa2cd28a2d7) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `secondFactorPolicy`: a second factor for privileged roles only (TOTP, the provider's MFA, or an exempt provider), `adminLoginChange`: an admin changed somebody else's password or 2FA; edu-ID: `eduIdMfaParams()` requires the 2-step login for one login, `eduIdUsedMfa(idToken)` checks it

## 0.1.2

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.1.1

### Patch Changes

- [#43](https://github.com/SebastianvonAllmen/vonall-libs/pull/43) [`fe30f17`](https://github.com/SebastianvonAllmen/vonall-libs/commit/fe30f178ce524e159b071eb4ad0ea3c841cd02c5) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - READMEs: the exports and options that were not named (`viaOf`, `guardRefusal`, `assertGuard`; `namespace`, `enforced()`; `pathOf`, `HEADER_LENGTH`, the `magic` argument; edu-ID's `alg`, `test`, `providerId`); auth's README no longer says the pages are still to come.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`ea26d89`](https://github.com/SebastianvonAllmen/vonall-libs/commit/ea26d8909f82a161b4e74930724229defdb09e72) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `eduIdProvider`, SWITCH edu-ID as an entry for better-auth's `genericOAuth` with `private_key_jwt` at the
  token endpoint, and `uniqueIdFromClaims`, a person's unique ID at their organisation.
