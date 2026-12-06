# @vonall/messages

## 0.2.1

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.2.0

### Minor Changes

- [#44](https://github.com/SebastianvonAllmen/vonall-libs/pull/44) [`7c2a3f3`](https://github.com/SebastianvonAllmen/vonall-libs/commit/7c2a3f3f1fee5320190aef44ecc2ab3a9fa1e3ca) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Less to wire in a Product. messages: `configureMessages({ locale })` sets the language of every `@vonall` package at once; a package's own `configure…Messages` now also takes only `overrides`. auth, mcp, shell: `@import "@vonall/<name>/styles.css"` replaces the `@source` line and brings the `.panel` and `.section-kicker` classes. mail: `EmailLayout` takes `colors`, a `header` snippet (a logo) and a `footer` snippet; `MAIL_COLORS` is exported.

## 0.1.1

### Patch Changes

- [#41](https://github.com/SebastianvonAllmen/vonall-libs/pull/41) [`83274d5`](https://github.com/SebastianvonAllmen/vonall-libs/commit/83274d5c92d9e8ff5e641dbe6d4f19c4afe61513) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - The README shows how a Product configures the packages' strings and how a package defines its own.

## 0.1.0

### Minor Changes

- [#16](https://github.com/SebastianvonAllmen/vonall-libs/pull/16) [`b2b45e6`](https://github.com/SebastianvonAllmen/vonall-libs/commit/b2b45e653396341b0023777d0d8de1ddee62f50d) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - One messages helper: `@vonall/messages` exports `defineMessages({ en, de })`, and every package's `configure…Messages({ locale })` takes the app's locale as is ("de-CH", "en-GB"), the language derived from it. In development, reading a package's strings before configuring them throws. The `Locale` type is gone. `@vonall/auth`: the near-duplicate keys `invalidEmailDot`, `passwordsDontMatchDot` and `passwordTooShortDot` are merged into `invalidEmail`, `passwordsMismatch` and `passwordTooShort`; `inviteIntro` takes the number of days.
