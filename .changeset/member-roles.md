---
"@vonall/auth-policies": minor
"@vonall/guard": patch
---

`rolePolicy({ grantable })`: who may give and take which role, of a user or of an organization's member (giving and taking are two permissions, a protected role such as owner is left alone, a role the app no longer lists can still be taken away), with `offered` for what the UI shows and `roleNames` to read better-auth's `user.role` or `member.role`. guard: the README shows `access` for an app without roles, with roles on the user, and with roles in an organization.
