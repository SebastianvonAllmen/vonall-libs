#!/usr/bin/env bash
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# Restores a backup (an archive written by the backup service) into the running stack:
#   scripts/restore.sh var/backup/daily-2026-10-30.tar.gz.age /path/to/age-key.txt
#
# Decrypts and unpacks the archive, stops the app, restores the newest database dump in the archive with
# pg_restore (replacing the current data) and the file storage volume, then starts the app again. The stack must be
# up (the database). Everything runs in containers: the host needs only docker.
#
# .env of the compose project: DB_USER (the owner of the tables), DB_NAME.
# deploy-kit.conf (optional): APP_SERVICES (web; stopped meanwhile), DB_SERVICE (db), STORAGE_SERVICE (init-storage;
# mounts the storage volume as root), STORAGE_PATH (/app/storage), STORAGE_MODE (777), AGE_IMAGE (alpine:3.22).
set -euo pipefail

ARCHIVE="${1:-}"
KEY_FILE="${2:-}"
if [[ -z "$ARCHIVE" || -z "$KEY_FILE" ]]; then
	echo "Usage: $0 <archive.tar.gz.age> <age-key-file>" >&2
	exit 2
fi
[[ -f "$ARCHIVE" ]] || { echo "Archive not found: $ARCHIVE" >&2; exit 2; }
[[ -f "$KEY_FILE" ]] || { echo "Key file not found: $KEY_FILE" >&2; exit 2; }
ARCHIVE="$(realpath "$ARCHIVE")"
KEY_FILE="$(realpath "$KEY_FILE")"

# The compose project: the checkout this script lies in
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
[[ -f deploy-kit.conf ]] && source ./deploy-kit.conf
APP_SERVICES="${APP_SERVICES:-web}"
DB_SERVICE="${DB_SERVICE:-db}"
STORAGE_SERVICE="${STORAGE_SERVICE:-init-storage}"
STORAGE_PATH="${STORAGE_PATH:-/app/storage}"
STORAGE_MODE="${STORAGE_MODE:-777}"
AGE_IMAGE="${AGE_IMAGE:-alpine:3.22}"

[[ -f .env ]] || { echo "No .env here: $PWD is no compose project" >&2; exit 2; }
# One value of the compose project's .env. The file is read, not run: compose's format is not the shell's
# (`MAIL_FROM=App <noreply@example.com>`), and a line of it must not become a command here
env_value() {
	sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" .env | tail -n 1 | sed -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
DB_USER="$(env_value DB_USER)"
DB_NAME="$(env_value DB_NAME)"
: "${DB_USER:?DB_USER is missing in .env}" "${DB_NAME:?DB_NAME is missing in .env}"

# Beside the backups, not in /tmp: the archive is unpacked here in full, and /tmp is often memory or small
mkdir -p var
WORK="$(mktemp -d "$PWD/var/restore.XXXXXX")"
trap 'rm -rf "${WORK:?}"' EXIT

echo "==> Decrypting and unpacking $ARCHIVE"
docker run --rm -i -v "$KEY_FILE":/key.txt:ro "$AGE_IMAGE" \
	sh -c 'apk add -q --no-cache age >/dev/null && age -d -i /key.txt' <"$ARCHIVE" >"$WORK/backup.tar.gz"
# The archive holds /backup/db (the volume of the dumps) and /backup/files (the storage volume).
# Unpacked here only to pick the dump; the files are unpacked again inside a container, as root,
# so they keep their owner (the app user). Member selection is avoided: GNU and busybox tar
# treat the leading slash differently.
tar -xzf "$WORK/backup.tar.gz" -C "$WORK"
# The newest dump of this database, by the date in its name: the volume may hold other databases' dumps
DUMP="$(find "$WORK/backup/db/last" -maxdepth 1 -type f -name "$DB_NAME-[0-9]*-[0-9]*.dump" 2>/dev/null | sort | tail -n 1)"
[[ -n "$DUMP" ]] || { echo "No dump of $DB_NAME found in the archive (backup/db/last/$DB_NAME-*.dump)" >&2; exit 1; }
[[ -d "$WORK/backup/files" ]] || { echo "No file storage found in the archive (backup/files)" >&2; exit 1; }
echo "    database dump: $(basename "$DUMP")"
echo "    files:         $(find "$WORK/backup/files" -type f | wc -l)"

# Of the app's services, the ones that run now: stopped meanwhile, started again afterwards
RUNNING=""
for service in $APP_SERVICES; do
	if [[ -n "$(docker compose ps -q --status running "$service" 2>/dev/null || true)" ]]; then RUNNING="$RUNNING $service"; fi
done
if [[ -n "$RUNNING" ]]; then
	echo "==> Stopping$RUNNING"
	# shellcheck disable=SC2086
	docker compose stop $RUNNING
fi

echo "==> Restoring the database $DB_NAME"
# As the owner (DB_USER). Other logins and roles belong to the server, not to the dump: they stay, and the app
# sets them up again with its migrations when it starts
# In one transaction: a restore that fails half-way leaves the database as it was
docker compose exec -T "$DB_SERVICE" pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction \
	-U "$DB_USER" -d "$DB_NAME" <"$DUMP"

echo "==> Restoring the file storage"
# The storage service mounts the volume as root
docker compose run --rm --no-deps -T --entrypoint sh -e STORAGE_PATH="$STORAGE_PATH" -e STORAGE_MODE="$STORAGE_MODE" "$STORAGE_SERVICE" -c \
	'mkdir /restore && tar -xzf - -C /restore 2>/dev/null && find "${STORAGE_PATH:?}" -mindepth 1 -delete && cp -a /restore/backup/files/. "$STORAGE_PATH"/ && chmod "$STORAGE_MODE" "$STORAGE_PATH"' \
	<"$WORK/backup.tar.gz"

if [[ -n "$RUNNING" ]]; then
	echo "==> Starting$RUNNING"
	# shellcheck disable=SC2086
	docker compose start $RUNNING
fi
echo "Restored $(basename "$ARCHIVE")."
