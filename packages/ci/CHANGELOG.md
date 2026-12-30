# @vonall/ci

## 0.1.2

### Patch Changes

- [#57](https://github.com/SebastianvonAllmen/vonall-libs/pull/57) [`3da079a`](https://github.com/SebastianvonAllmen/vonall-libs/commit/3da079aa0e85bbe2c88f664af48d841f8847a8a4) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - `templates/gitlab-ci.yml`: an image and a release are only built from a protected tag `vX.Y.Z` on the default branch (job `release_tag_on_main`). Protect the tags `v*` in the project, and copy the job and the `.release` rules into a pipeline made from the template.

## 0.1.1

### Patch Changes

- [#46](https://github.com/SebastianvonAllmen/vonall-libs/pull/46) [`4bf0c6e`](https://github.com/SebastianvonAllmen/vonall-libs/commit/4bf0c6e044f1a6c72069076b0fd7155b05b826e9) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - Republished through npm trusted publishing, so the package carries a provenance statement. No code change.

## 0.1.0

### Minor Changes

- [#39](https://github.com/SebastianvonAllmen/vonall-libs/pull/39) [`1281ee3`](https://github.com/SebastianvonAllmen/vonall-libs/commit/1281ee3c648b99f466d5f3b4e1895ffc95823912) Thanks [@SebastianvonAllmen](https://github.com/SebastianvonAllmen)! - First release: `vonall-ci local` (every CI step locally, with logs), `release-notes` (the changelog section of a tag,
  or a failure), `trivyignore` (accepted vulnerabilities need a reason and an expiry), and pipeline templates for
  GitLab and GitHub.
  `changelog fold|version|release`: changelog fragments into `## [next]`, and `## [next]` into a release.
