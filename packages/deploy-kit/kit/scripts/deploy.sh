#!/usr/bin/env bash
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# Deploys the newest release tag of this repository on the server. Run every five minutes by the timer
# (scripts/install-deploy-timer.sh), or by hand: scripts/deploy.sh
#
# Fetches the tags, and when there is a newer vX.Y.Z than the deployed one: takes a backup, checks the tag out,
# pulls the pinned images and restarts what changed. Does nothing on plain commits of the branch: the tag is the
# deploy decision. Only a tag whose commit is on the branch is deployed, so nothing reaches the server that did
# not go through a review; and only one that continues the deployed one, so nothing goes back to older code. A
# pre-release (v1.2.0-rc1) is no release. Logs to var/logs/deploy/YYYY-MM-DD.log and to the journal
# (journalctl -t <NAME>-deploy).
#
# Before a deploy it makes sure the disk has room: with less than DEPLOY_MIN_FREE_GB free where Docker keeps its data
# or on the checkout's filesystem, it removes the images no container uses, and when that is not enough it does not
# deploy. After a deploy it removes the images no container uses, so old releases do not pile up.
#
# deploy-kit.conf (optional): DEPLOY_BRANCH (main), DB_BACKUP_SERVICE (db-backup), BACKUP_SERVICE (backup),
# BACKUP_CONF (daily.conf), DEPLOY_MIN_FREE_GB (3, 0 turns the check off).
#
# The backup services are down and the release that repairs them must go out: DEPLOY_WITHOUT_BACKUP=1 scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
[[ -f deploy-kit.conf ]] && source ./deploy-kit.conf
BRANCH="${DEPLOY_BRANCH:-main}"
DB_BACKUP_SERVICE="${DB_BACKUP_SERVICE:-db-backup}"
BACKUP_SERVICE="${BACKUP_SERVICE:-backup}"
BACKUP_CONF="${BACKUP_CONF:-daily.conf}"
MIN_FREE_GB="${DEPLOY_MIN_FREE_GB:-3}"
RELEASE='^v[0-9]+\.[0-9]+\.[0-9]+$'

LOG_DIR=var/logs/deploy
mkdir -p "$LOG_DIR"
# Every line also goes to the host's journal (and from there to wherever the host ships it), tagged
# <NAME>-deploy, ERROR lines with priority err: journalctl -t <NAME>-deploy
JOURNAL_TAG="${NAME:+$NAME-}deploy"
journal() {
	command -v logger >/dev/null 2>&1 || return 0
	local priority=user.info
	[[ "$1" == ERROR* ]] && priority=user.err
	logger -t "$JOURNAL_TAG" -p "$priority" -- "$1" 2>/dev/null || true
}
log() {
	local line
	line="$(date -Is) $*"
	echo "$line" >>"$LOG_DIR/$(date +%F).log"
	journal "$*"
	[[ -t 1 ]] && echo "$line" || true
}
# The output of `docker compose up`, line by line
log_compose() {
	local line
	while IFS= read -r line; do
		echo "$(date -Is) compose: $line" >>"$LOG_DIR/$(date +%F).log"
		journal "compose: $line"
	done <<<"$1"
}
# What stays wrong run after run is logged once, and again when it changes
log_once() {
	[[ "$(cat var/deploy-last-error 2>/dev/null)" == "$*" ]] && return 0
	echo "$*" >var/deploy-last-error
	log "$@"
}

# The filesystems a deploy writes to, each once: Docker's (images, volumes, the database's files) and the checkout's
# (var/: the logs, the backup archives). A line each: the KiB free, then where it is mounted
filesystems() {
	local docker_root path
	docker_root="$(docker info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
	for path in ${docker_root:+"$docker_root"} .; do
		df -P -k -- "$path" 2>/dev/null | awk 'NR == 2 { free = $4; for (i = 0; i < 5; i++) sub(/^[^ ]+ +/, ""); print free, $0 }' || true
	done | sort -u -k 2
}
# "12.3 GB free on /" for each filesystem; with an argument only those with less than that many GB free
disk_free() {
	filesystems | awk -v below="${1:-}" 'below == "" || $1 < below * 1048576 {
		free = $1; $1 = ""; printf "%s%.1f GB free on%s", sep, free / 1048576, $0; sep = ", " }'
}
# Removes every image no container uses. An image of a container that is stopped, or only created (a one-shot
# service such as a migration), stays; containers and volumes are never touched. Says how much it freed
prune_images() {
	local out
	if out="$(docker image prune -a -f 2>&1)"; then
		out="${out##*$'\n'}"
		echo "${out#Total reclaimed space: } freed"
	else
		echo "failed: ${out//$'\n'/ }"
	fi
}

# One deploy at a time
exec 9>var/deploy.lock
flock -n 9 || exit 0

# The branch by name as well: the check below needs it, also in a clone of only one branch. Tags as origin has
# them: one deleted or moved there is deleted or moved here. A fetch that hangs must not hold the lock for ever
if ! FETCH_ERROR="$(timeout 120 git fetch --force --prune origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" "+refs/tags/*:refs/tags/*" 2>&1)"; then
	log_once "ERROR git fetch failed: ${FETCH_ERROR//$'\n'/ } (deploy key, ~/.ssh/config of this user, network?)"
	exit 1
fi

# The last tag this script deployed, not what is checked out: after a `git pull` HEAD may sit on the
# tag's commit without the images having been pulled
CURRENT="$(cat var/deployed-tag 2>/dev/null || true)"
[[ "$CURRENT" =~ $RELEASE ]] && git rev-parse -q --verify "refs/tags/$CURRENT^{commit}" >/dev/null || CURRENT=none

# The newest release tag above the deployed one that may be deployed. One that may not is passed over and named
# in the log, so it does not hold up the releases below it
NEWEST=""
REFUSED=""
while read -r TAG; do
	[[ "$TAG" == "$CURRENT" ]] && break
	if ! git merge-base --is-ancestor "$TAG^{commit}" "origin/$BRANCH"; then
		# A tag on a commit that is not on the branch was not reviewed
		REFUSED+="$TAG (its commit $(git rev-parse --short "$TAG^{commit}") is not on $BRANCH) "
	elif [[ "$CURRENT" != none ]] && ! git merge-base --is-ancestor "$CURRENT^{commit}" "$TAG^{commit}"; then
		REFUSED+="$TAG (it does not continue $CURRENT: it sits on older code) "
	else
		NEWEST="$TAG"
		break
	fi
done < <(git tag --list 'v[0-9]*' --sort=-v:refname | grep -E "$RELEASE" || true)

if [[ -n "$REFUSED" ]]; then
	log_once "ERROR not deploying $REFUSED"
fi
if [[ -z "$NEWEST" ]]; then
	[[ -z "$REFUSED" ]] || exit 1
	exit 0
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
	log_once "ERROR not deploying $NEWEST: the checkout has local changes ($(git status --porcelain --untracked-files=no | tr '\n' ' '))"
	exit 1
fi

# A full disk takes the stack down with the deploy: the database cannot write its lock file and does not get
# healthy, so `up` fails and the app stays down. So with too little free, the images no container uses go first
# (old releases'), and when that is not enough, nothing is pulled, backed up or restarted
if ! [[ "$MIN_FREE_GB" =~ ^[0-9]+$ ]]; then
	log_once "ERROR not deploying $NEWEST: DEPLOY_MIN_FREE_GB=$MIN_FREE_GB in deploy-kit.conf is not a whole number of GB"
	exit 1
fi
LOW="$(disk_free "$MIN_FREE_GB")"
if [[ -n "$LOW" ]]; then
	PRUNED="$(prune_images)"
	LOW="$(disk_free "$MIN_FREE_GB")"
	if [[ -n "$LOW" ]]; then
		log_once "ERROR not deploying $NEWEST: $LOW, less than DEPLOY_MIN_FREE_GB=$MIN_FREE_GB also after removing the images no container uses. The running release stays as it is; free space and it deploys on the next run"
		exit 1
	fi
	log "Low on disk: removed the images no container uses ($PRUNED), now $(disk_free)"
fi

log "Deploying $NEWEST (currently $CURRENT)"

# A backup before the update. Only the very first deploy goes without: the backup services do not run yet then.
# Later, services that are down are a reason not to deploy, not a reason to skip the backup
running() {
	[[ -n "$(docker compose ps -q --status running "$1" 2>/dev/null)" ]]
}
# A deploy that failed after its backup is tried again every five minutes: the backup of the last hour will do
if [[ -n "$(find var/backup-before-deploy -mmin -60 2>/dev/null)" && "$(cat var/backup-before-deploy)" == "$NEWEST" ]]; then
	log "Backup before the update: the one written for $NEWEST less than an hour ago"
elif running "$DB_BACKUP_SERVICE" && running "$BACKUP_SERVICE"; then
	if docker compose exec -T "$DB_BACKUP_SERVICE" /backup.sh >/dev/null 2>&1 &&
		docker compose exec -T "$BACKUP_SERVICE" sh -c "set -a; . /etc/dockervolumebackup/conf.d/$BACKUP_CONF; set +a; backup" >/dev/null 2>&1; then
		echo "$NEWEST" >var/backup-before-deploy
		log "Backup before the update written"
	else
		log "ERROR the backup before the update failed: not deploying $NEWEST"
		exit 1
	fi
elif [[ "$CURRENT" == none ]]; then
	log "No backup before the update: nothing is deployed yet and the backup services do not run"
elif [[ "${DEPLOY_WITHOUT_BACKUP:-}" == 1 ]]; then
	log "No backup before the update: the backup services do not run and DEPLOY_WITHOUT_BACKUP=1 is set"
else
	log_once "ERROR not deploying $NEWEST: the backup services ($DB_BACKUP_SERVICE, $BACKUP_SERVICE) do not run, so there is no backup before the update. Start them, or run DEPLOY_WITHOUT_BACKUP=1 scripts/deploy.sh"
	exit 1
fi

# Where the checkout is now, to go back to
BEFORE="$(git symbolic-ref -q --short HEAD || git rev-parse HEAD)"
git checkout -q "$NEWEST"
if ! PULL="$(docker compose pull -q 2>&1)"; then
	log_compose "$PULL"
	log "ERROR pulling the images of $NEWEST failed: going back to $CURRENT ($BEFORE). Disk: $(disk_free)"
	git checkout -q "$BEFORE"
	exit 1
fi
[[ -z "$PULL" ]] || log_compose "$PULL"
if ! UP="$(docker compose up -d --remove-orphans --quiet-pull 2>&1)"; then
	log_compose "$UP"
	# The checkout stays on the tag, as the containers that did start are its: the next run tries again
	log "ERROR starting $NEWEST failed (above): $(docker compose ps --format '{{.Service}}={{.State}}' 2>/dev/null | tr '\n' ' ')Disk: $(disk_free)"
	exit 1
fi
[[ -z "$UP" ]] || log_compose "$UP"
echo "$NEWEST" >var/deployed-tag
: >var/deploy-last-error
log "Deployed $NEWEST: $(docker compose ps --format '{{.Service}}={{.State}}' | tr '\n' ' ')"
# The previous release's images are not kept for a way back: a rollback is a new release, and its `pull` fetches them
log "Removed the images no container uses ($(prune_images)), now $(disk_free)"
