---
"@vonall/storage": minor
"@vonall/row-security": minor
"@vonall/guard": patch
"@vonall/base": patch
---

storage: a refused, oversized or missing file throws a `StorageError` with a `code` (`"refused"`, `"too-large"`, `"not-found"`), so a caller can tell it from a failure; `read` of an id without a file now says "File not found". row-security: `rowSecurityCoverage({ also })` counts tables the schema folder does not spell out; the README says how to adopt it in a Drizzle project and what to do with `missing()`. guard, base: the READMEs show an upload as a command and the logger's signatures.
