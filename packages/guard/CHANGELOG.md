# @vonall/guard

## 0.1.3

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.
- Updated dependencies [[`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9)]:
  - @vonall/messages@0.2.1

## 0.1.2

### Patch Changes

- Updated dependencies [[`7c2a3f3`](https://github.com/SebastianvonAllmen/vonall-libs/commit/7c2a3f3f1fee5320190aef44ecc2ab3a9fa1e3ca)]:
  - @vonall/messages@0.2.0

## 0.1.1

### Patch Changes

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`83274d5`](https://github.com/SebastianvonAllmen/vonall-libs/commit/83274d5c92d9e8ff5e641dbe6d4f19c4afe61513) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - storage: a refused, oversized or missing file throws a `StorageError` with a `code` (`"refused"`, `"too-large"`, `"not-found"`), so a caller can tell it from a failure; `read` of an id without a file now says "File not found". row-security: `rowSecurityCoverage({ also })` counts tables the schema folder does not spell out; the README says how to adopt it in a Drizzle project and what to do with `missing()`. guard, base: the READMEs show an upload as a command and the logger's signatures.

- [#43](https://github.com/SebastianvonAllmen/vonall-libs/pull/43) [`fe30f17`](https://github.com/SebastianvonAllmen/vonall-libs/commit/fe30f178ce524e159b071eb4ad0ea3c841cd02c5) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - READMEs: the exports and options that were not named (`viaOf`, `guardRefusal`, `assertGuard`; `namespace`, `enforced()`; `pathOf`, `HEADER_LENGTH`, the `magic` argument; edu-ID's `alg`, `test`, `providerId`); auth's README no longer says the pages are still to come.

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`25d8142`](https://github.com/SebastianvonAllmen/vonall-libs/commit/25d8142c04725f2af46d54e870aca298446b34f0) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `rolePolicy({ grantable })`: who may give and take which role, of a user or of an organization's member (giving and taking are two permissions, a protected role such as owner is left alone, a role the app no longer lists can still be taken away), with `offered` for what the UI shows and `roleNames` to read better-auth's `user.role` or `member.role`. guard: the README shows `access` for an app without roles, with roles on the user, and with roles in an organization.
- Updated dependencies [[`83274d5`](https://github.com/SebastianvonAllmen/vonall-libs/commit/83274d5c92d9e8ff5e641dbe6d4f19c4afe61513)]:
  - @vonall/messages@0.1.1

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`f75fb77`](https://github.com/SebastianvonAllmen/vonall-libs/commit/f75fb7714ca8651b4ded8b96f698058ec90135e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - New package: guarded remote functions (`guardedQuery`, `guardedCommand`, `guardedForm`, `publicQuery`) with permission, platform-admin and per-call checks, `requireAccess`/`requirePermission` for page loads, and login return paths that only lead to the app's own pages.
  `onRefused` is told every refusal of a signed-in user with what refused it, for the log.
