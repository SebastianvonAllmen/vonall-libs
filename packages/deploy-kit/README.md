# @vonall/deploy-kit

A server that deploys itself and can be restored. For an app that runs with Docker Compose on one machine, from a
repository that holds the compose file with pinned images.

- **Deploy by tag.** Every five minutes the server fetches the tags and deploys the newest `vX.Y.Z`, if its commit is
  on `main`: no CI job needs access to the server, and nothing runs that was not merged.
- **Backup.** A database dump every night with rotation (7 days, 4 weeks, 3 months), and the dumps plus the files as
  one archive encrypted with [age](https://age-encryption.org). A backup is taken before every update.
- **Restore.** One script puts an archive back, and a test does that for real: it writes a row and a file, backs up,
  wipes, restores and compares.

The scripts are copied into your repository, because the server runs them from its checkout:

```sh
npx @vonall/deploy-kit sync     # writes scripts/ and ops/, commit them
npx @vonall/deploy-kit check    # in CI: fails when one was changed in the repository
```

| File | What it does |
| --- | --- |
| `scripts/deploy.sh` | Deploys the newest release tag; logs to `var/logs/deploy/` and the journal |
| `scripts/install-deploy-timer.sh` | Runs it every five minutes: systemd timer (user or system), else cron |
| `scripts/restore.sh <archive> <age key>` | Puts a backup back: database and files |
| `scripts/backup-restore-test.sh` | The round trip, for CI |
| `ops/db-backup/backup.sh` | One dump with rotation, run inside the `db-backup` service |
| `ops/backup/*.conf` | When archives are written and how long they are kept (yours to change) |

## What your repository brings

A compose file with the services the scripts talk to. `kit/compose.example.yml` in this package has them by their
default names: `db`, `web`, `init-storage`, `db-backup`, `backup`. And in `.env`: `DB_USER` (the owner of the tables),
`DB_PASSWORD`, `DB_NAME`, `BACKUP_AGE_PUBLIC_KEY`. The age key file itself stays off the server.

`deploy-kit.conf` at the root, a shell file, for what differs from the defaults:

```sh
NAME=boat-log                    # the timer is boat-log-deploy.timer; needed by install-deploy-timer.sh
# DEPLOY_BRANCH=main             # a tag must be on it
# APP_SERVICES="web"             # stopped while restoring
# DB_SERVICE=db
# DB_BACKUP_SERVICE=db-backup
# BACKUP_SERVICE=backup
# BACKUP_CONF=daily.conf         # the archive taken before an update, and by the test
# DEPLOY_MIN_FREE_GB=3           # free space a deploy needs (whole GB); 0 turns the check off
# STORAGE_SERVICE=init-storage   # mounts the storage volume as root
# STORAGE_PATH=/app/storage
# STORAGE_MODE=777
```

## On the server

```sh
git clone <your infrastructure repository> && cd <it>
cp .env-example .env                  # and fill it in
scripts/install-deploy-timer.sh       # DRY_RUN=1 shows what it would install
```

From then on a release is a tag: `git tag v1.4.0 && git push --tags`. `scripts/deploy.sh` by hand deploys at once.

Every line of `var/logs/deploy/` also goes to the host's journal through `logger`, tagged `<NAME>-deploy` (`deploy`
without a `NAME`), `ERROR` lines with priority `err`: `journalctl -t boat-log-deploy`. A host that ships its journal
(Promtail, Alloy, Vector) ships the deploys with it. Without `logger` only the file is written.

What it refuses, with an `ERROR` line in `var/logs/deploy/`:

- a tag that is not on the branch, or that sits on older code than the deployed one (it deploys the newest tag
  below it that is fine). A pre-release like `v1.4.0-rc1` is no release and is passed over
- a checkout with local changes
- an update without a backup: the backup failed, or the backup services do not run. Only the very first deploy goes
  without one. When the release that repairs the backup services must go out: `DEPLOY_WITHOUT_BACKUP=1 scripts/deploy.sh`
- an update with too little disk: less than `DEPLOY_MIN_FREE_GB` free where Docker keeps its data or on the
  checkout's filesystem, also after removing the images no container uses. Nothing is pulled, backed up or restarted;
  it deploys on the next run once there is room

A full disk takes the stack down with the deploy: the database cannot write its lock file, does not get healthy, and
`up` fails. So before a deploy, with less than `DEPLOY_MIN_FREE_GB` (3) free, it removes the images no container uses
(`docker image prune -a`) and checks again. 3 GB holds a release's new images, the backup before the update and room
for the database to write. After every deploy it removes the images no container uses as well, so old releases do
not pile up. An image of a stopped or only created container (a one-shot service such as `migrate`) stays;
containers and volumes are never removed. It prunes for the whole host, so other projects' unused images go too.
When pulling or starting fails, the log says how much is free.

When the images cannot be pulled it goes back to what was checked out. When starting fails, it says so and tries
again on the next run, with the backup it took (for an hour).

A rollback is a new release: revert on the branch and tag a higher version. Its images are pulled again, the old
ones are not kept on the server.

`restore.sh` and the round trip read `DB_USER` and `DB_NAME` from `.env` without running the file. A restore happens
in one transaction, and unpacks the archive under `var/`, so that needs the archive's size there once more.
`backup.sh` only ever deletes dumps of its own database (`PGDATABASE`: letters, digits, `.`, `_`, `-`).

## The round trip in CI

`scripts/restore-test.env` is the throwaway `.env` of the test (`DB_USER`, `DB_NAME` and whatever your compose file
asks for). The test adds a fresh age key, starts `db db-backup backup`, and removes everything afterwards. It refuses
to run where a `.env` exists.

```sh
# deploy-kit.conf, optional
# RESTORE_TEST_COMPOSE_FILE="docker-compose.local.yml:scripts/restore-test.override.yml"
# RESTORE_TEST_SERVICES="db db-backup backup"
# RESTORE_TEST_SCRATCH="secrets/storage_key"   # files the stack needs; written for the test, removed after
# RESTORE_TEST_VAR="backup"                    # folders under var/ the stack writes as root
# RESTORE_TEST_FILE_OWNER=10001                # the app's user, whose files must come back as theirs
```

`scripts/restore-test-after.sh`, when there, runs after the checks with the stack still up: for what only your stack
has.

## Changing a script

Here, not in the repository that uses it: `check` fails on a local edit. `pnpm test:unit` runs `deploy.sh` against
real git repositories with a stand-in for docker, and the rotation of the dumps; `pnpm test:docker` runs the whole
round trip with containers.
