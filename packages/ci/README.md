# @vonall/ci

What a pipeline checks, as one command that runs the same locally, on GitLab and on GitHub. No dependencies.

```sh
pnpm add -D @vonall/ci
```

| Command | |
| --- | --- |
| `vonall-ci local [--steps a,b,c]` | runs the `package.json` scripts CI runs, in order, each with a log; stops at the first failure and prints the end of its log. Default steps: `check,lint,test:unit,test:db,build,test:e2e`; one the project lacks is skipped |
| `vonall-ci release-notes <tag> [--changelog FILE] [--out FILE]` | prints the changelog section `## [<tag>]`; fails when it is missing or empty, so no release goes out without notes |
| `vonall-ci trivyignore [FILE]` | every accepted finding in `.trivyignore.yaml` has a `statement` and an `expired_at` that has not passed |

```json
{ "scripts": { "ci:local": "vonall-ci local" } }
```

Run `pnpm ci:local` before marking a pull request ready: CI minutes are limited, and an agent reads a local log
faster than a pipeline's.

## The changelog of a release

Unreleased entries stand under `## [next]`, in sections (`### 🚀 Features`, `### 🛠️ Fixes`, `### ⚙️ Chores`,
`### 📋 Deployment checklist`). A merge request brings its entries as a fragment `changelog/<topic>.md` in the same
sections, so two never conflict in `CHANGELOG.md`.

| Command | What it does |
| --- | --- |
| `vonall-ci changelog fold` | sorts the fragments into `## [next]`, each entry under its section, and removes them |
| `vonall-ci changelog version [--features minor]` | the version after the last tag: the next patch, or the next minor when there is a feature |
| `vonall-ci changelog release <version>` | turns `## [next]` into `## [<version>] - <today>` with a new, empty `## [next]` above; sets `"version"` of `package.json`; prints the notes. Fails when there is nothing to release |

A release skill then only decides what a rule cannot: whether the entries are complete and readable.

## Templates

`templates/gitlab-ci.yml` and `templates/github-ci.yml` are pipelines to copy, not to include: a pipeline is short,
and each project changes it. The logic that must not drift is in the commands above.

## As functions

```js
import { runLocal, runStep, releaseNotes, checkTrivyIgnore } from "@vonall/ci";
```

`runStep(script, { cwd, env, logDir })` is for a script that runs steps in several folders.
