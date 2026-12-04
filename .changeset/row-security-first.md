---
"@vonall/row-security": minor
---

First release: `createRowSecurity` (a `pg` pool whose connections act as the user of the current request, `run`,
`runAsSystem`, the start-up check), `helperSql`/`roleSql` for the migrations, and `rowSecurityCoverage`, a test that
finds every table no policy covers.
