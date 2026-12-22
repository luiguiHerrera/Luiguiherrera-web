"""Execute the offline producer, persistence, scheduler and observer contracts and map their real assertions to WEB-03."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
# Use actual assertion names so losing/skipping an obligation fails the audit.
SCENARIOS = [
    ("Cron omitido", ["absent slot, denied read and initialization"]),
    ("Cron duplicado", ["RUNNING is durable before acquisition", "OFR route publishes a verified observation"]),
    ("Ejecución retrasada", ["late genuine receipt retains its success"]),
    ("Interrupción durante adquisición", ["an acquisition interrupted after start", "in progress lease and interrupted acquisition"]),
    ("Interrupción durante persistencia", ["a failed finish or read-back never claims persisted operational evidence", "unreadable archive blocks acquisition, ambiguous read-back blocks claims"]),
    ("HTTP 429", ["OFR route: upstream 503/429 or invalid HTTP 200"]),
    ("HTTP 503", ["OFR route: upstream 503/429 or invalid HTTP 200", "synthetic two-session lifecycle"]),
    ("HTTP 200 con contenido inválido", ["OFR route: upstream 503/429 or invalid HTTP 200"]),
    ("Cuota agotada", ["quota, HTTP auth errors, identity and incomplete data retain seed"]),
    ("Datos anteriores al corte", ["verified unchanged source within its publication window", "pending does not conceal two missing mature sessions"]),
    ("Histórico parcial", ["upstream 429/503, corrupt data, wrong identity, or missing sessions", "older, incomplete, unrepresentable or future candidates"]),
    ("Escritura concurrente", ["a race does not certify our write", "concurrent hosts reserve a single acquisition"]),
    ("Almacenamiento caído", ["unreadable storage and failed admission of the start", "failed archive, storage outage, cold readback"]),
    ("Arranque en frío", ["a real OFR revision is acquired once", "real production reader stays passive"]),
    ("Publicación ausente del lector", ["consistent cut and hash prove the current public reading", "synthetic two-session lifecycle"]),
    ("Recuperación posterior", ["synthetic two-session lifecycle", "test_material_change_and_simultaneous_recovery"]),
    ("Fallo del supervisor", ["test_unreachable_observer_preserves_previous_incident_and_deduplicates_its_own", "test_missing_previous_independent_run_is_detected_before_recovery"]),
    ("Alertas duplicadas", ["test_sliding_date_does_not_repeat_alert", "test_pending_and_running_do_not_recover_incident"]),
    ("Finde, festivo y cierre anticipado", ["Thanksgiving and weekend targets use economic sessions", "OFR target uses two preceding business days"]),
    ("Preview intenta utilizar producción", ["preview blocks writes and provider access", "preview and an unscoped development process cannot touch production editions", "preview, missing or expired agreement"]),
]
NODE_SUITES = [
    "lib/dashboard/operation-edition.test.ts", "lib/dashboard/private-operation-edition.test.mjs",
    "lib/dashboard/model-cron-integration.test.mjs", "lib/dashboard/flow-operation.test.mjs",
    "lib/dashboard/sector-scheduled.test.ts", "scripts/qa-web03-lifecycle.test.mjs",
] + sorted(str(p.relative_to(ROOT)) for p in (ROOT / "lib/operations").glob("*.test.ts"))
PYTHON_SUITE = "scripts/test-dashboard-operations-watch.py"


def execute(args):
    p = subprocess.run(args, cwd=ROOT, env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"),
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if p.returncode:
        sys.stderr.write(p.stdout)
        raise SystemExit(p.returncode)
    return p.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    node = execute(["node", "--import", "./scripts/trends-test-register.mjs", "--experimental-test-module-mocks",
                    "--experimental-strip-types", "--test", "--test-reporter=tap", *NODE_SUITES])
    python = execute([sys.executable, PYTHON_SUITE, "-v"])
    n = [m.group(1).strip() for m in re.finditer(r"^ok \d+ - (.+)$", node, re.M)]
    p = re.findall(r"^(test_[a-z0-9_]+)\s+\(.*?\).*?\.\.\. ok$", python, re.M)
    counters = dict((k, int(v)) for k, v in re.findall(r"^# (tests|pass|fail|skipped|cancelled) (\d+)$", node, re.M))
    if counters.get("fail") != 0 or counters.get("skipped") != 0 or counters.get("cancelled") != 0 or counters.get("tests") != len(n):
        raise SystemExit("Node TAP missing, partial or contains failures/skips")
    if len(p) == 0 or f"Ran {len(p)} tests" not in python or not re.search(r"^OK$", python, re.M):
        raise SystemExit("Python results missing or incomplete")
    titles = n + p
    matrix = []
    for row, (name, prefixes) in enumerate(SCENARIOS, start=1):
        passed = []
        for prefix in prefixes:
            matched = [title for title in titles if title.startswith(prefix)]
            if len(matched) != 1:
                raise SystemExit(f"Scenario {row}: expected one passed assertion for {prefix!r}, found {len(matched)}")
            passed.append(matched[0])
        matrix.append({"scenario": row, "name": name, "passedAssertions": passed})
    evidence = {"testTransport": "controlled data source and storage doubles", "node": counters, "pythonPassed": len(p),
                "suitesSHA256": {file: hashlib.sha256((ROOT / file).read_bytes()).hexdigest() for file in [*NODE_SUITES, PYTHON_SUITE]},
                "allPassedTests": titles, "scenarios": matrix}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(matrix)} scenarios; Node {len(n)} passed; Python {len(p)} passed.")


if __name__ == "__main__":
    main()
