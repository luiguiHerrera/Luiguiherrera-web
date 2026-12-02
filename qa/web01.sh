#!/usr/bin/env bash
# Run only the existing WEB-01 web checks against the already-built final checkout.
set -euo pipefail
engine=$1
product=$PWD
shopt -s nullglob
builds=("$RUNNER_TEMP"/dashboard-trees.*/candidate)
test "${#builds[@]}" -eq 1
build=${builds[0]}
test -f "$build/.next/BUILD_ID"
out=$RUNNER_TEMP/web01
mkdir -p "$out"
(
  cd "$build"
  export VERCEL_ENV=preview VERCEL_GIT_COMMIT_SHA="$GITHUB_SHA"
  export NODE_OPTIONS="--import=./scripts/qa-web03-offline.mjs" WEB03_QA_NETWORK_TRACE="$out/blocked-hosts.jsonl"
  exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 31876
) > "$RUNNER_TEMP/private-web01-server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
ready=0
for i in {1..120}; do
  if curl -sf --max-time 5 http://127.0.0.1:31876/robots.txt >/dev/null; then ready=1; break; fi
  kill -0 "$server"
  sleep 1
done
test "$ready" -eq 1
status=0
node scripts/qa-web01-operational.mjs http://127.0.0.1:31876 "$out" "$engine" || status=1
if [[ "$engine" = chromium ]]; then
  node scripts/qa-web01-runtime.mjs http://127.0.0.1:31876 "$out/runtime-product.json" || status=1
fi
exit "$status"
