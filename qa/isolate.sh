#!/usr/bin/env bash
# Ubuntu GitHub-hosted runner. Package and browser installation happens before isolation.
set -euo pipefail
uid=$(id -u)
gid=$(id -g)
test "$uid" -ne 0
exec sudo unshare --net -- sh -ec '
  ip link set dev lo up
  test "$(ip -o link show | wc -l)" -eq 1
  test -z "$(ip route show default)"
  test -z "$(ip -6 route show default)"
  uid=$1
  gid=$2
  shift 2
  exec setpriv --reuid "$uid" --regid "$gid" --init-groups -- "$@"
' sh "$uid" "$gid" env -i "PATH=$PATH" "HOME=$HOME" "GITHUB_SHA=$GITHUB_SHA" "RUNNER_TEMP=$RUNNER_TEMP" \
  "WEB03_EVIDENCE=${WEB03_EVIDENCE:-}" "WEB02_TOOLS=${WEB02_TOOLS:-}" \
  NEXT_TELEMETRY_DISABLED=1 STAT_LEVELS_LIVE_DATA=false PYTHONDONTWRITEBYTECODE=1 "$@"
