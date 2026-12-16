#!/usr/bin/env bash
set -euo pipefail
engine=$1
frozen=30ff623875c0e557b92f6ff99a0318bf3f85bba0
evidence=$RUNNER_TEMP/dashboard-audit
stage=$(mktemp -d "$RUNNER_TEMP/dashboard-trees.XXXXXX")
mkdir -p "$evidence"
pids=()
stop() { for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap stop EXIT
for variant in candidate baseline; do
  sha=$frozen
  port=31903
  if [[ "$variant" = candidate ]]; then sha=$GITHUB_SHA; port=31902; fi
  tree=$stage/$variant
  mkdir "$tree"
  git archive "$sha" | tar -xf - -C "$tree"
  cmp package-lock.json "$tree/package-lock.json"
  if [[ "$(uname -s)" = Darwin ]]; then
    cp -cR node_modules "$tree/node_modules"
  else
    cp -a --reflink=auto node_modules "$tree/node_modules"
  fi
  node --experimental-strip-types scripts/qa-dashboard-ofr-fixture.mjs "$tree"
  (
    cd "$tree"
    export VERCEL_ENV=preview VERCEL_GIT_COMMIT_SHA="$sha"
    export NODE_OPTIONS="--import=./scripts/qa-web03-offline.mjs" WEB03_QA_NETWORK_TRACE="$evidence/$variant-blocked-hosts.jsonl"
    npm run build
    exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$port"
  ) > "$RUNNER_TEMP/dashboard-$variant-server.log" 2>&1 &
  pid=$!
  pids+=("$pid")
  ready=0
  for i in {1..300}; do
    if curl -sf --max-time 5 "http://127.0.0.1:$port/robots.txt" >/dev/null; then ready=1; break; fi
    kill -0 "$pid"
    sleep 1
  done
  test "$ready" -eq 1
done
cmp "$stage/baseline/qa-ofr-private/oracle.json" "$stage/candidate/qa-ofr-private/oracle.json"
cp "$stage/baseline/qa-ofr-private/oracle.json" "$evidence/ofr-oracle.json"
status=0
node --experimental-strip-types scripts/qa-dashboard-parity.mjs "$engine" "$evidence/$engine-parity.json" "$evidence/ofr-oracle.json" "$stage/baseline" || status=1
node scripts/qa-web02-dashboard.mjs http://127.0.0.1:31902 "$evidence" "$engine" || status=1
exit "$status"
