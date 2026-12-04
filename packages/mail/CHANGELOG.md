# @vonall/mail

## 0.3.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`bf0dc59`](https://github.com/SebastianvonAllmen/vonall-libs/commit/bf0dc59d3aab7a041b63133aa7f0c4f6c3077cc1) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Mail without a login for a relay that accepts mails by network (`smtp.host` and `from` only), `attachments` on a mail, `inline` pictures sent along with a mail that shows them (`cid:`), a sender as `{ name, address }`, `mailer.problem` naming what is missing in the SMTP settings, and the exports `smtpSettings` and `unindent`.

## 0.2.0

### Minor Changes

- [#16](https://github.com/SebastianvonAllmen/vonall-libs/pull/16) [`b2b45e6`](https://github.com/SebastianvonAllmen/vonall-libs/commit/b2b45e653396341b0023777d0d8de1ddee62f50d) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - One messages helper: `@vonall/messages` exports `defineMessages({ en, de })`, and every package's `configure…Messages({ locale })` takes the app's locale as is ("de-CH", "en-GB"), the language derived from it. In development, reading a package's strings before configuring them throws. The `Locale` type is gone. `@vonall/auth`: the near-duplicate keys `invalidEmailDot`, `passwordsDontMatchDot` and `passwordTooShortDot` are merged into `invalidEmail`, `passwordsMismatch` and `passwordTooShort`; `inviteIntro` takes the number of days.

### Patch Changes

- Updated dependencies [[`b2b45e6`](https://github.com/SebastianvonAllmen/vonall-libs/commit/b2b45e653396341b0023777d0d8de1ddee62f50d)]:
  - @vonall/messages@0.1.0

## 0.1.1

### Patch Changes

- The changelog ships in the package, for the Products' `/update` skill.

## 0.1.0

### Minor Changes

- The first release: `createMailer` over any SMTP server (off without a host), `EmailLayout`, `renderMail`, messages in English and German.
