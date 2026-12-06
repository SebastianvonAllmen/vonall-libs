# @vonall/row-security

## 0.2.1

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.2.0

### Minor Changes

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`83274d5`](https://github.com/SebastianvonAllmen/vonall-libs/commit/83274d5c92d9e8ff5e641dbe6d4f19c4afe61513) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - storage: a refused, oversized or missing file throws a `StorageError` with a `code` (`"refused"`, `"too-large"`, `"not-found"`), so a caller can tell it from a failure; `read` of an id without a file now says "File not found". row-security: `rowSecurityCoverage({ also })` counts tables the schema folder does not spell out; the README says how to adopt it in a Drizzle project and what to do with `missing()`. guard, base: the READMEs show an upload as a command and the logger's signatures.

### Patch Changes

- [#43](https://github.com/SebastianvonAllmen/vonall-libs/pull/43) [`fe30f17`](https://github.com/SebastianvonAllmen/vonall-libs/commit/fe30f178ce524e159b071eb4ad0ea3c841cd02c5) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - READMEs: the exports and options that were not named (`viaOf`, `guardRefusal`, `assertGuard`; `namespace`, `enforced()`; `pathOf`, `HEADER_LENGTH`, the `magic` argument; edu-ID's `alg`, `test`, `providerId`); auth's README no longer says the pages are still to come.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`2842940`](https://github.com/SebastianvonAllmen/vonall-libs/commit/2842940e63c9e108eda7b02f02e78865a9ffeb29) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `createRowSecurity` (a `pg` pool whose connections act as the user of the current request, `run`,
  `runAsSystem`, the start-up check), `helperSql`/`roleSql` for the migrations, and `rowSecurityCoverage`, a test that
  finds every table no policy covers. The app runs as a login of its own, neither superuser nor owner:
  `setUpDatabaseRoles` creates it after the migrations, `appLoginOf`/`tooMightyLogin` check it at start.
