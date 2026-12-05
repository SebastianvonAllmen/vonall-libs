---
"@vonall/messages": minor
"@vonall/mail": minor
"@vonall/auth": minor
"@vonall/mcp": minor
"@vonall/shell": minor
---

Less to wire in a Product. messages: `configureMessages({ locale })` sets the language of every `@vonall` package at once; a package's own `configure…Messages` now also takes only `overrides`. auth, mcp, shell: `@import "@vonall/<name>/styles.css"` replaces the `@source` line and brings the `.panel` and `.section-kicker` classes. mail: `EmailLayout` takes `colors`, a `header` snippet (a logo) and a `footer` snippet; `MAIL_COLORS` is exported.
