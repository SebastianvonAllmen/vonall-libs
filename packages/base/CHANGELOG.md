# @vonall/base

## 0.1.2

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.1.1

### Patch Changes

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`83274d5`](https://github.com/SebastianvonAllmen/vonall-libs/commit/83274d5c92d9e8ff5e641dbe6d4f19c4afe61513) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - storage: a refused, oversized or missing file throws a `StorageError` with a `code` (`"refused"`, `"too-large"`, `"not-found"`), so a caller can tell it from a failure; `read` of an id without a file now says "File not found". row-security: `rowSecurityCoverage({ also })` counts tables the schema folder does not spell out; the README says how to adopt it in a Drizzle project and what to do with `missing()`. guard, base: the READMEs show an upload as a command and the logger's signatures.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`b356294`](https://github.com/SebastianvonAllmen/vonall-libs/commit/b356294044ad3e5699b760d801e91565b1ae31e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - New package: `createLogger` (JSON lines, pretty in dev), `readSecret`/`requireSecret` (`<NAME>_FILE` before `<NAME>`), `fetchWithRetry` and `retry` with backoff, `startJob` (once per process, never overlapping) and `createErrors` (errors logged under the id the user is shown).
