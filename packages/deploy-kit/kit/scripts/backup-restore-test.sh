#!/usr/bin/env bash
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# Round trip of a backup, for CI (docker-in-docker) and runnable locally:
#   scripts/backup-restore-test.sh
# Starts the database and the backup services with a throwaway .env, writes a table row and a file, takes a dump
# and an archive, wipes both, restores with scripts/restore.sh and checks that the row and the file are back.
# Needs docker only. It writes its own .env and removes it and var/backup at the end, so it refuses to run where
# a .env exists: run it from a fresh clone, never in a deployment.
#
# scripts/restore-test.env: the throwaway .env (DB_USER, DB_NAME and whatever the compose file asks for);
# BACKUP_AGE_PUBLIC_KEY is added with a fresh key.
# deploy-kit.conf (optional): NAME, RESTORE_TEST_COMPOSE_FILE (the project's default), RESTORE_TEST_SERVICES
# (db db-backup backup), RESTORE_TEST_SCRATCH (files the stack needs that the test writes and removes, e.g. a
# secret), RESTORE_TEST_VAR (folders under var/ the stack writes: backup), RESTORE_TEST_FILE_OWNER (10001, the
# app's user), and the names restore.sh reads. scripts/restore-test-after.sh, when there, runs after the checks
# with the stack still up.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
[[ -f deploy-kit.conf ]] && source ./deploy-kit.conf
DB_SERVICE="${DB_SERVICE:-db}"
DB_BACKUP_SERVICE="${DB_BACKUP_SERVICE:-db-backup}"
BACKUP_SERVICE="${BACKUP_SERVICE:-backup}"
BACKUP_CONF="${BACKUP_CONF:-daily.conf}"
STORAGE_SERVICE="${STORAGE_SERVICE:-init-storage}"
STORAGE_PATH="${STORAGE_PATH:-/app/storage}"
AGE_IMAGE="${AGE_IMAGE:-alpine:3.22}"
ENV_TEMPLATE="${RESTORE_TEST_ENV:-scripts/restore-test.env}"
SERVICES="${RESTORE_TEST_SERVICES:-$DB_SERVICE $DB_BACKUP_SERVICE $BACKUP_SERVICE}"
SCRATCH="${RESTORE_TEST_SCRATCH:-}"
VAR_DIRS="${RESTORE_TEST_VAR:-backup}"
FILE_OWNER="${RESTORE_TEST_FILE_OWNER:-10001}"
PREFIX="${BACKUP_CONF%.conf}"

[[ -f "$ENV_TEMPLATE" ]] || { echo "Missing $ENV_TEMPLATE: the throwaway .env of the test" >&2; exit 2; }
for path in .env $SCRATCH; do
	[[ ! -e "$path" ]] || { echo "Refusing to run: $path exists here. Use a fresh clone." >&2; exit 2; }
done
for dir in $VAR_DIRS; do
	# One that cannot be read counts as not empty
	if [[ -e "var/$dir" ]] && ! { [[ -r "var/$dir" && -x "var/$dir" ]] && [[ -z "$(ls -A "var/$dir")" ]]; }; then
		echo "Refusing to run: var/$dir is not empty. Use a fresh clone." >&2
		exit 2
	fi
done

# A project of its own, whatever the shell says: `down -v` at the end must never meet a real project's volumes
export COMPOSE_PROJECT_NAME="${NAME:-deploy-kit}-restore-test"
if [[ -n "${RESTORE_TEST_COMPOSE_FILE:-}" ]]; then export COMPOSE_FILE="$RESTORE_TEST_COMPOSE_FILE"; fi
# Inside the checkout: with docker-in-docker (CI) the daemon sees only the build directory, a
# bind mount of a path elsewhere (the age key for restore.sh) becomes an empty directory.
mkdir -p var
WORK="$(mktemp -d "$PWD/var/restore-test.XXXXXX")"
cleanup() {
	docker compose down -v --remove-orphans >/dev/null 2>&1 || true
	# What the stack wrote under var/ belongs to root
	for dir in $VAR_DIRS; do
		docker run --rm -v "$PWD/var":/var/kit -e DIR="$dir" "$AGE_IMAGE" sh -c 'rm -rf "/var/kit/${DIR:?}"' >/dev/null 2>&1 || true
	done
	rm -rf "${WORK:?}"
	for path in .env $SCRATCH; do rm -f "./${path:?}"; done
}
trap cleanup EXIT

# Throwaway config: the project's test values plus a fresh age key pair
AGE_KEY="$WORK/age-key.txt"
docker run --rm "$AGE_IMAGE" sh -c 'apk add -q --no-cache age >/dev/null && age-keygen 2>/dev/null' >"$AGE_KEY"
PUBLIC_KEY="$(grep -o 'age1[a-z0-9]*' "$AGE_KEY" | head -n 1)"
[[ -n "$PUBLIC_KEY" ]] || { echo "Could not make an age key" >&2; exit 1; }
{ cat "$ENV_TEMPLATE"; echo; echo "BACKUP_AGE_PUBLIC_KEY=$PUBLIC_KEY"; } >.env
for path in $SCRATCH; do
	mkdir -p "$(dirname "$path")"
	echo "test-key" >"$path"
done
# One value of the compose project's .env. The file is read, not run: compose's format is not the shell's
# (`MAIL_FROM=App <noreply@example.com>`), and a line of it must not become a command here
env_value() {
	sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" .env | tail -n 1 | sed -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
DB_USER="$(env_value DB_USER)"
DB_NAME="$(env_value DB_NAME)"
: "${DB_USER:?DB_USER is missing in $ENV_TEMPLATE}" "${DB_NAME:?DB_NAME is missing in $ENV_TEMPLATE}"

echo "==> Starting $SERVICES"
# shellcheck disable=SC2086
docker compose up -d --wait $SERVICES
sleep 5
RESTARTING="$(docker compose ps --status restarting --format '{{.Service}}' | tr '\n' ' ')"
# shellcheck disable=SC2086
[[ -z "$RESTARTING" ]] || { echo "Services crash-looping: $RESTARTING" >&2; docker compose logs $RESTARTING --tail 5 >&2; exit 1; }

FILE="11111111-1111-4111-8111-111111111111.pdf"
storage() {
	docker compose run --rm --no-deps -T --entrypoint sh -e STORAGE_PATH="$STORAGE_PATH" -e FILE="$FILE" -e FILE_OWNER="$FILE_OWNER" "$STORAGE_SERVICE" -c "$1"
}

echo "==> Writing a row and a file"
docker compose exec -T "$DB_SERVICE" psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c \
	"CREATE TABLE restore_check (id int PRIMARY KEY, note text); INSERT INTO restore_check VALUES (1, 'before backup');"
storage 'printf "%%PDF-restore-check" > "$STORAGE_PATH/$FILE" && chown "$FILE_OWNER:$FILE_OWNER" "$STORAGE_PATH/$FILE"'

echo "==> Taking the dump and the archive"
docker compose exec -T "$DB_BACKUP_SERVICE" /backup.sh
docker compose exec -T "$BACKUP_SERVICE" sh -c "set -a; . /etc/dockervolumebackup/conf.d/$BACKUP_CONF; set +a; backup"
# shellcheck disable=SC2012
ARCHIVE="$(ls var/backup/"$PREFIX"-*.tar.gz.age | grep -v -- '-latest\.' | head -n 1)"
echo "    archive: $ARCHIVE ($(stat -c %s "$ARCHIVE") bytes)"

echo "==> Wiping the row and the file"
docker compose exec -T "$DB_SERVICE" psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "DROP TABLE restore_check;"
storage 'find "${STORAGE_PATH:?}" -mindepth 1 -delete'

echo "==> Restoring"
scripts/restore.sh "$ARCHIVE" "$AGE_KEY"

echo "==> Checking"
NOTE="$(docker compose exec -T "$DB_SERVICE" psql -tA -U "$DB_USER" -d "$DB_NAME" -c "SELECT note FROM restore_check WHERE id = 1")"
[[ "$NOTE" == "before backup" ]] || { echo "Row not restored: '$NOTE'" >&2; exit 1; }
CONTENT="$(storage 'cat "$STORAGE_PATH/$FILE"; stat -c " %u" "$STORAGE_PATH/$FILE"')"
[[ "$CONTENT" == "%PDF-restore-check $FILE_OWNER" ]] || { echo "File not restored: '$CONTENT'" >&2; exit 1; }

if [[ -f scripts/restore-test-after.sh ]]; then
	echo "==> scripts/restore-test-after.sh"
	bash scripts/restore-test-after.sh
fi

echo "Backup and restore round trip OK."
