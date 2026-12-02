#!/usr/bin/env bash
set -euo pipefail
qa=$(cd "$(dirname "$0")" && pwd)
checkout=$(pwd)
work="$RUNNER_TEMP/qa-views"
python3 "$qa/prepare.py" "$checkout" "$work" "$RUNNER_TEMP/producer.zip"
cd "$work/candidate"
# Keep the original orchestration and browser assertions. Only the local archive source changes.
python3 - <<'PY'
from pathlib import Path
src=Path('scripts/qa-dashboard-local.sh').read_text()
old='git archive "$sha" | tar -xf - -C "$tree"'
assert src.count(old)==1
Path('run-verified-views.sh').write_text(src.replace(old,'tar -xf "$RUNNER_TEMP/qa-views/$sha.tar" -C "$tree"'))
PY
# The qualifier copies node_modules with cp -a, so use a real dependency directory at this location.
unlink node_modules
cp -a --reflink=auto "$checkout/node_modules" node_modules
bash run-verified-views.sh "$1"
