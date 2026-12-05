#!/usr/bin/env bash
set -euo pipefail

channel=${1:-}
target=${2:-}
case "$channel" in
  staging|stable) ;;
  *) echo "Choose staging or stable." >&2; exit 1 ;;
esac
if [[ ! "$target" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Use the full 40-character commit SHA." >&2
  exit 1
fi

git fetch --prune origin '+refs/heads/*:refs/remotes/origin/*'
if ! git merge-base --is-ancestor "$target" refs/remotes/origin/main; then
  echo "The candidate must be on origin/main." >&2
  exit 1
fi

stable=$(git rev-parse refs/remotes/origin/stable)
staging=$(git rev-parse --verify refs/remotes/origin/staging 2>/dev/null || true)
previous=$staging
if [[ "$channel" == stable ]]; then
  previous=$stable
  if [[ "$target" != "$stable" && "$target" != "$staging" ]]; then
    echo "Promote and verify this exact commit on staging first." >&2
    exit 1
  fi
fi
if ! git merge-base --is-ancestor "$stable" "$target" ||
   ! git merge-base --is-ancestor "${previous:-$stable}" "$target"; then
  echo "The candidate must fast-forward $channel and contain the current stable commit." >&2
  exit 1
fi
echo "$previous"
