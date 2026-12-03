#!/bin/sh
# Puts this checkout's machine side on a Black 4 machine and runs setup there:
#   machine/deploy.sh <ssh-host> [machine-name]
# It copies the files machine/release-files.txt lists (setup.sh, agentctl, the
# door, the Black 4 connector and the sign-in gate ...) to ~/workforce/.staging
# on the machine and runs setup.sh from there, which ends with `agentctl
# doctor` and fails when the machine cannot run agents. Safe to run again.
# Running agents keep running; restart them (agentctl op "start") to pick up a
# new connector or agentctl behaviour that applies at start.
# Machines then keep themselves current from their release channel (agentctl,
# "self-update"); a hand deploy stays until the channel's next release. A first
# deploy is what installs that.
# BLACK4_WORKFORCE_ROOT=workforce-dev puts a second runner in ~/workforce-dev
# on the machine instead (a folder under the machine user's home), with its own
# agents, sign-ins and cron lines; the real ~/workforce is not touched.
set -eu
HOST=${1:?usage: machine/deploy.sh <ssh-host> [machine-name]}
NAME=${2:-}
cd "$(dirname "$0")/.."
DIR=${BLACK4_WORKFORCE_ROOT:-workforce}
case "$NAME" in *[!A-Za-z0-9._-]*) echo "machine name may use letters, digits, . _ -" >&2; exit 1 ;; esac
case "$DIR" in ""|.*|*[!A-Za-z0-9._-]*) echo "BLACK4_WORKFORCE_ROOT is a folder name under the machine's home: letters, digits, . _ -" >&2; exit 1 ;; esac
# The machine files: one list, shared with agentctl self-update.
FILES=$(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' machine/release-files.txt)
# What the machine runs now, for release.json: this commit, -dirty with local changes.
LABEL=$(git rev-parse --short=12 HEAD 2>/dev/null || echo checkout)
git diff --quiet HEAD -- $FILES 2>/dev/null || LABEL="$LABEL-dirty"
# shellcheck disable=SC2086  # one path per word, by design
COPYFILE_DISABLE=1 tar -czf - $FILES |
  ssh "$HOST" "set -e; R=\$HOME/$DIR; S=\$R/.staging; rm -rf \"\$S\"; mkdir -p \"\$S\"; tar -xzf - -C \"\$S\"; BLACK4_WORKFORCE_ROOT=\"\$R\" MACHINE_NAME='$NAME' sh \"\$S/machine/setup.sh\"; BLACK4_WORKFORCE_ROOT=\"\$R\" \"\$R/bin/agentctl\" self-update --manual '$LABEL' >/dev/null"
