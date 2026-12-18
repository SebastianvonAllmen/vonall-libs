# @vonall/deploy-kit

## 0.2.0

### Minor Changes

- [#55](https://github.com/SebastianvonAllmen/vonall-libs/pull/55) [`03f4ac6`](https://github.com/SebastianvonAllmen/vonall-libs/commit/03f4ac610091a74546173d2af5f92ab7f226a032) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `deploy.sh` checks the free disk before a deploy (`DEPLOY_MIN_FREE_GB` in `deploy-kit.conf`, default 3): when low it removes the images no container uses, and when still low it does not touch the running stack. After every deploy it removes the images no container uses, so old releases no longer fill the disk. When pulling or starting fails, the log says why and how much is free. Run `npx @vonall/deploy-kit sync`.

## 0.1.2

### Patch Changes

- [#53](https://github.com/SebastianvonAllmen/vonall-libs/pull/53) [`3423e89`](https://github.com/SebastianvonAllmen/vonall-libs/commit/3423e895cbfb51e3795405b36ab083cdfd3299b0) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `deploy.sh` also logs every line to the host's journal (`journalctl -t <NAME>-deploy`, errors with priority `err`); run `npx @vonall/deploy-kit sync`.

## 0.1.1

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`7791d10`](https://github.com/SebastianvonAllmen/vonall-libs/commit/7791d10e910b6c67c5d8a21341d13275afcbbf7f) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: a server that deploys the newest reviewed release tag by itself, a nightly database dump with rotation,
  an encrypted backup, `restore.sh`, and a test that really restores. `vonall-deploy-kit sync` copies the scripts into a
  repository, `check` keeps them equal.
