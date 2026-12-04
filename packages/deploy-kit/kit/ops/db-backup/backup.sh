#!/bin/sh
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# One database dump: pg_dump in custom format (restore with pg_restore) into the volume of the dumps. Run nightly by
# the db-backup service, before an update by scripts/deploy.sh, and by hand:
#   docker compose exec db-backup /backup.sh
#   last/<db>-YYYYMMDD-HHMMSS.dump   every dump of the last two days; the archive and scripts/restore.sh
#                                    read the newest
#   daily/<db>-YYYYMMDD.dump         the last dump of a day,   7 kept
#   weekly/<db>-YYYYWW.dump          the last dump of a week,  4 kept (ISO week)
#   monthly/<db>-YYYYMM.dump         the last dump of a month, 3 kept
# Names and folders as prodrigestivill/postgres-backup-local writes them, so its dumps rotate on. daily/, weekly/
# and monthly/ are hard links of the dump in last/: no extra space.
# Connection from the environment: PGHOST, PGDATABASE, PGUSER, PGPASSWORD. BACKUP_DIR (/backups) is where to.
set -eu
B="${BACKUP_DIR:-/backups}"
: "${PGDATABASE:?PGDATABASE is not set}"
mkdir -p "$B/last" "$B/daily" "$B/weekly" "$B/monthly"

# One dump at a time (the nightly one and one before an update)
exec 9>"$B/.lock"
flock 9

NAME="$PGDATABASE-$(date +%Y%m%d-%H%M%S).dump"
# Written under a temporary name first, so a failed or running dump is never the newest *.dump
pg_dump -Fc -Z6 -f "$B/last/.$NAME.partial"
mv "$B/last/.$NAME.partial" "$B/last/$NAME"
ln -f "$B/last/$NAME" "$B/daily/$PGDATABASE-$(date +%Y%m%d).dump"
ln -f "$B/last/$NAME" "$B/weekly/$PGDATABASE-$(date +%G%V).dump"
ln -f "$B/last/$NAME" "$B/monthly/$PGDATABASE-$(date +%Y%m).dump"

# last/: older than two days, left-over partial files. All folders: the *-latest.dump symlinks of
# postgres-backup-local
find "$B/last" -mindepth 1 -maxdepth 1 ! -name "$NAME" \( -name '.*.partial' -o -mmin +2880 \) -delete
find "$B/last" "$B/daily" "$B/weekly" "$B/monthly" -mindepth 1 -maxdepth 1 -type l -delete
# The newest N by name (the date in it), the rest deleted
keep() {
	ls -1 "$B/$1" | grep "^$PGDATABASE-[0-9]*\.dump\$" | sort -r | tail -n "+$(($2 + 1))" | while read -r f; do
		find "$B/$1" -mindepth 1 -maxdepth 1 -name "$f" -delete
	done
}
keep daily 7
keep weekly 4
keep monthly 3
echo "$(date -Is) dump written: $NAME ($(stat -c %s "$B/last/$NAME") bytes)"
