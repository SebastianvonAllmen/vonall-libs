# @vonall/row-security

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`2842940`](https://github.com/SebastianvonAllmen/vonall-libs/commit/2842940e63c9e108eda7b02f02e78865a9ffeb29) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `createRowSecurity` (a `pg` pool whose connections act as the user of the current request, `run`,
  `runAsSystem`, the start-up check), `helperSql`/`roleSql` for the migrations, and `rowSecurityCoverage`, a test that
  finds every table no policy covers. The app runs as a login of its own, neither superuser nor owner:
  `setUpDatabaseRoles` creates it after the migrations, `appLoginOf`/`tooMightyLogin` check it at start.
