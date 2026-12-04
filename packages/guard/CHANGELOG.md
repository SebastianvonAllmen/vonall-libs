# @vonall/guard

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`f75fb77`](https://github.com/SebastianvonAllmen/vonall-libs/commit/f75fb7714ca8651b4ded8b96f698058ec90135e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - New package: guarded remote functions (`guardedQuery`, `guardedCommand`, `guardedForm`, `publicQuery`) with permission, platform-admin and per-call checks, `requireAccess`/`requirePermission` for page loads, and login return paths that only lead to the app's own pages.
  `onRefused` is told every refusal of a signed-in user with what refused it, for the log.
