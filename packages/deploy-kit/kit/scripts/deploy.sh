#!/usr/bin/env bash
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# Deploys the newest release tag of this repository on the server. Run every five minutes by the timer
# (scripts/install-deploy-timer.sh), or by hand: scripts/deploy.sh
#
# Fetches the tags, and when the newest vX.Y.Z differs from the deployed one: takes a backup, checks the tag out,
# pulls the pinned images and restarts what changed. Does nothing on plain commits of the branch: the tag is the
# deploy decision. Only a tag whose commit is on the branch is deployed, so nothing reaches the server that did
# not go through a review. Logs to var/logs/deploy/YYYY-MM-DD.log.
#
# deploy-kit.conf (optional): DEPLOY_BRANCH (main), DB_BACKUP_SERVICE (db-backup), BACKUP_SERVICE (backup),
# BACKUP_CONF (daily.conf).
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
[[ -f deploy-kit.conf ]] && source ./deploy-kit.conf
BRANCH="${DEPLOY_BRANCH:-main}"
DB_BACKUP_SERVICE="${DB_BACKUP_SERVICE:-db-backup}"
BACKUP_SERVICE="${BACKUP_SERVICE:-backup}"
BACKUP_CONF="${BACKUP_CONF:-daily.conf}"

LOG_DIR=var/logs/deploy
mkdir -p "$LOG_DIR"
log() {
	local line
	line="$(date -Is) $*"
	echo "$line" >>"$LOG_DIR/$(date +%F).log"
	[[ -t 1 ]] && echo "$line" || true
}

# One deploy at a time
exec 9>var/deploy.lock
flock -n 9 || exit 0

# The branch by name as well: the check below needs it, also in a clone of only one branch
if ! FETCH_ERROR="$(git fetch -q --tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" 2>&1)"; then
	log "ERROR git fetch failed: ${FETCH_ERROR//$'\n'/ } (deploy key, ~/.ssh/config of this user, network?)"
	exit 1
fi
NEWEST="$(git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -n 1)"
# The last tag this script deployed, not what is checked out: after a `git pull` HEAD may sit on the
# tag's commit without the images having been pulled
CURRENT="$(cat var/deployed-tag 2>/dev/null || echo none)"
[[ -n "$NEWEST" ]] || exit 0
[[ "$NEWEST" != "$CURRENT" ]] || exit 0
# A tag on a commit that is not on the branch was not reviewed: it stays undeployed, and the log says so
# every run until the tag is deleted
if ! git merge-base --is-ancestor "$NEWEST^{commit}" "origin/$BRANCH"; then
	log "ERROR not deploying $NEWEST: its commit $(git rev-parse --short "$NEWEST^{commit}") is not on $BRANCH"
	exit 1
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
	log "ERROR not deploying $NEWEST: the checkout has local changes ($(git status --porcelain --untracked-files=no | tr '\n' ' '))"
	exit 1
fi

log "Deploying $NEWEST (currently $CURRENT)"

# A backup before the update, when the backup services already run (not on the very first deploy)
if [[ -n "$(docker compose ps -q --status running "$DB_BACKUP_SERVICE" 2>/dev/null)" && -n "$(docker compose ps -q --status running "$BACKUP_SERVICE" 2>/dev/null)" ]]; then
	if docker compose exec -T "$DB_BACKUP_SERVICE" /backup.sh >/dev/null 2>&1 &&
		docker compose exec -T "$BACKUP_SERVICE" sh -c "set -a; . /etc/dockervolumebackup/conf.d/$BACKUP_CONF; set +a; backup" >/dev/null 2>&1; then
		log "Backup before the update written"
	else
		log "ERROR the backup before the update failed: not deploying $NEWEST"
		exit 1
	fi
else
	log "No backup before the update: the backup services are not running yet"
fi

git checkout -q "$NEWEST"
if ! docker compose pull -q; then
	log "ERROR pulling the images of $NEWEST failed: going back to $CURRENT"
	[[ "$CURRENT" != none ]] && git checkout -q "$CURRENT"
	exit 1
fi
docker compose up -d --remove-orphans --quiet-pull 2>&1 | sed "s/^/$(date -Is) compose: /" >>"$LOG_DIR/$(date +%F).log"
echo "$NEWEST" >var/deployed-tag
docker image prune -f >/dev/null 2>&1 || true
log "Deployed $NEWEST: $(docker compose ps --format '{{.Service}}={{.State}}' | tr '\n' ' ')"
