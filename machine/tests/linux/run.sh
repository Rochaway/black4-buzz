#!/bin/sh
# Proves machine/setup.sh on Linux, in Docker: an ubuntu:24.04 container as a
# non-root user with passwordless sudo runs the real setup.sh from this
# checkout (as deploy.sh would, from ~/workforce/.staging), then shows the
# pinned programs run, a headless Chromium page loads and screenshots, and
# the systemd units agentctl writes. systemd itself does not run in the
# container, so enabling the units and a reboot are not exercised here.
#   machine/tests/linux/run.sh [linux/arm64|linux/amd64]   (default: the host's)
# Downloads are cached in a Docker volume per platform (black4-linux-<arch>),
# so a second run is quick; `docker volume rm` it to start clean.
set -eu
cd "$(dirname "$0")/../../.."
PLATFORM=${1:-linux/$(case "$(uname -m)" in arm64|aarch64) echo arm64 ;; *) echo amd64 ;; esac)}
ARCH=${PLATFORM#linux/}
docker build --platform "$PLATFORM" -t "black4-linux-machine:$ARCH" machine/tests/linux
exec docker run --rm --platform "$PLATFORM" -v "$PWD:/src:ro" -v "black4-linux-$ARCH:/home/agent/workforce" \
  -e MACHINE_NAME="linux-$ARCH-test" "black4-linux-machine:$ARCH" sh /src/machine/tests/linux/prove.sh
