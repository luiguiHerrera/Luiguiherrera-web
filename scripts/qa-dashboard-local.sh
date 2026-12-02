#!/usr/bin/env bash
set -euo pipefail
engine=$1
frozen=30ff623875c0e557b92f6ff99a0318bf3f85bba0
evidence=$RUNNER_TEMP/dashboard-audit
mkdir -p "$evidence"
export VERCEL_ENV=preview WEB03_QA_NETWORK_TRACE="$evidence/blocked-hosts.jsonl"
export NODE_OPTIONS="--import=./scripts/qa-web03-offline.mjs"
export VERCEL_GIT_COMMIT_SHA="$GITHUB_SHA"
npm run build
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 31902 > "$RUNNER_TEMP/dashboard-server.log" 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for i in {1..60}; do
  if curl -sf --max-time 5 http://127.0.0.1:31902/robots.txt >/dev/null; then break; fi
  kill -0 "$server_pid"
  sleep 1
done
# Compare the checked-out product to a build of the frozen commit with the same dependencies.
baseline=$RUNNER_TEMP/qa-dashboard-frozen
mkdir -p "$baseline"
git archive "$frozen" | tar -xf - -C "$baseline"
cmp package-lock.json "$baseline/package-lock.json"
cp -a --reflink=auto node_modules "$baseline/node_modules"
(
  cd "$baseline"
  export VERCEL_GIT_COMMIT_SHA="$frozen"
  npm run build
  exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 31903
) > "$RUNNER_TEMP/dashboard-baseline-server.log" 2>&1 &
baseline_pid=$!
trap 'kill "$server_pid" "$baseline_pid" 2>/dev/null || true' EXIT
for i in {1..300}; do
  if curl -sf --max-time 5 http://127.0.0.1:31903/robots.txt >/dev/null; then break; fi
  kill -0 "$baseline_pid"
  sleep 1
done
# Both Node servers keep their provider-outage fixture. Playwright runs as a normal client.
unset NODE_OPTIONS
status=0
node --experimental-strip-types scripts/qa-dashboard-parity.mjs "$engine" "$evidence/$engine-parity.json" || status=1
node scripts/qa-web02-dashboard.mjs http://127.0.0.1:31902 "$evidence" "$engine" || status=1
exit "$status"
