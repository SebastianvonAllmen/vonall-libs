#!/usr/bin/env bash
# From @vonall/deploy-kit: change it there, `vonall-deploy-kit check` fails on an edit here.
#
# Installs the schedule that runs scripts/deploy.sh every five minutes for this checkout:
#   scripts/install-deploy-timer.sh            # as the user who owns the checkout, no root needed
#   sudo scripts/install-deploy-timer.sh       # as root: a system-wide systemd timer instead
#
# Without root it prefers a systemd *user* timer (needs lingering, so it also runs while you are
# logged out) and falls back to a crontab entry when lingering cannot be enabled.
# DRY_RUN=1 prints what would be installed and changes nothing.
#
# deploy-kit.conf: NAME, the project's short name; the timer is <NAME>-deploy.timer.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
[[ -f "$REPO/deploy-kit.conf" ]] && source "$REPO/deploy-kit.conf"
NAME="${NAME:?Set NAME in deploy-kit.conf, the short name of the project: the timer becomes <NAME>-deploy.timer}"
[[ "$NAME" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "NAME must be lower-case letters, digits and dashes, got '$NAME'" >&2; exit 2; }
# The path goes into a unit file and a crontab line as it is
[[ "$REPO" =~ ^[A-Za-z0-9/._-]+$ ]] || { echo "The path of the checkout may hold letters, digits, / . _ and - only, got '$REPO'" >&2; exit 2; }
USER="${USER:-$(id -un)}"
UNIT="$NAME-deploy"
RUN="/usr/bin/env bash $REPO/scripts/deploy.sh"
dry() { [[ "${DRY_RUN:-}" == 1 ]]; }

TIMER="[Unit]
Description=Check for a new release of $NAME every five minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
Persistent=true

[Install]
WantedBy=timers.target
"

install_system() {
	local owner
	owner="$(stat -c %U "$REPO")"
	local service="[Unit]
Description=Deploy the newest release tag of $NAME
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$owner
WorkingDirectory=$REPO
ExecStart=$RUN
"
	if dry; then echo "Would write /etc/systemd/system/$UNIT.{service,timer} (User=$owner) and enable the timer"; return; fi
	printf '%s' "$service" >"/etc/systemd/system/$UNIT.service"
	printf '%s' "$TIMER" >"/etc/systemd/system/$UNIT.timer"
	systemctl daemon-reload
	systemctl enable --now "$UNIT.timer"
	echo "Installed: system timer $UNIT.timer runs scripts/deploy.sh in $REPO as $owner every five minutes."
	systemctl list-timers "$UNIT.timer" --no-pager
}

install_user() {
	local dir="$HOME/.config/systemd/user"
	local service="[Unit]
Description=Deploy the newest release tag of $NAME

[Service]
Type=oneshot
WorkingDirectory=$REPO
ExecStart=$RUN
"
	if dry; then echo "Would write $dir/$UNIT.{service,timer}, enable lingering for $USER and enable the timer"; return; fi
	mkdir -p "$dir"
	printf '%s' "$service" >"$dir/$UNIT.service"
	printf '%s' "$TIMER" >"$dir/$UNIT.timer"
	systemctl --user daemon-reload
	systemctl --user enable --now "$UNIT.timer"
	echo "Installed: user timer $UNIT.timer runs scripts/deploy.sh in $REPO every five minutes."
	systemctl --user list-timers "$UNIT.timer" --no-pager
}

install_cron() {
	local line="*/5 * * * * cd $REPO && $RUN >>$REPO/var/logs/deploy/cron.log 2>&1"
	if dry; then echo "Would add to the crontab of $USER: $line"; return; fi
	mkdir -p "$REPO/var/logs/deploy"
	( crontab -l 2>/dev/null | grep -vF "$REPO/scripts/deploy.sh" || true; echo "$line" ) | crontab -
	echo "Installed: crontab entry of $USER runs scripts/deploy.sh in $REPO every five minutes (crontab -l)."
}

# Lingering lets the user's systemd timers run without a login session; enabling it for oneself
# is allowed on most systems, otherwise an admin must run `loginctl enable-linger $USER`
linger_enabled() {
	[[ "$(loginctl show-user "$USER" --property=Linger --value 2>/dev/null)" == yes ]]
}

if [[ $EUID -eq 0 ]]; then
	install_system
elif command -v systemctl >/dev/null && systemctl --user show-environment >/dev/null 2>&1 \
	&& { linger_enabled || { ! dry && loginctl enable-linger "$USER" 2>/dev/null && linger_enabled; } || { dry && echo "Would try: loginctl enable-linger $USER"; }; }; then
	install_user
elif command -v crontab >/dev/null; then
	echo "No root and no systemd user session with lingering: using cron."
	install_cron
else
	echo "Neither root, a systemd user session with lingering, nor crontab is available: run scripts/deploy.sh from your own scheduler." >&2
	exit 1
fi
