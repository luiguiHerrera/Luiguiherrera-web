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
if [[ "$1" == webkit && "$2" == 1 ]]; then
  old=$(mktemp -d "$RUNNER_TEMP/previous-audit.XXXXXX")
  mkdir "$old/scripts"
  cp scripts/qa-dashboard-{parity,contrast}.mjs "$old/scripts/"
  (cd "$old" && git apply "$qa/previous-audit.patch")
  # Execute the old assertions against the same servers and fixtures, separately from the required pass.
  sed 's@./qa-dashboard-contrast.mjs@./qa-previous-contrast.mjs@' "$old/scripts/qa-dashboard-parity.mjs" > scripts/qa-previous-parity.mjs
  cp "$old/scripts/qa-dashboard-contrast.mjs" scripts/qa-previous-contrast.mjs
  python3 - <<'END'
from pathlib import Path
f=Path('run-verified-views.sh')
s=f.read_text()
needle='exit "$status"'
assert s.count(needle)==1
f.write_text(s.replace(needle,'node --experimental-strip-types scripts/qa-previous-parity.mjs "$engine" "$evidence/previous-parity.json" "$evidence/ofr-oracle.json" "$stage/baseline" || echo "Previous audit recorded"\n'+needle))
END
fi
bash run-verified-views.sh "$1"
