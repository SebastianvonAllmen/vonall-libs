---
"@vonall/guard": minor
---

New package: guarded remote functions (`guardedQuery`, `guardedCommand`, `guardedForm`, `publicQuery`) with permission, platform-admin and per-call checks, `requireAccess`/`requirePermission` for page loads, and login return paths that only lead to the app's own pages.
`onRefused` is told every refusal of a signed-in user with what refused it, for the log.
