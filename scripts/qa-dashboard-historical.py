"""Run the original dashboard assertions against verified editions, and current contracts on HEAD."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "scripts/qa-dashboard-historical"
SECTOR = "47e985d3aa2c986f123ce5ceea0fdae4f0c2ecdf"
VIX = "5ab0ee3792925bd07e9387878bfe9c83cefdb9d0"
DASH = "lib/dashboard/"
LANES = (
    ("sector", SECTOR, ["sector-failure-handling.test.mjs", "regime-scoring-consumers.test.mjs"], 15),
    ("vix", VIX, ["vix-presentation.test.mjs"], 49),
)

def git(*args, cwd=ROOT, data=None, env=None):
    return subprocess.run(["git", *args], input=data, cwd=cwd, env=env, capture_output=True, check=True).stdout

def run(name, revision, cwd, files, count, env, flags=()):
    command = ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types",
               "--experimental-test-module-mocks", "--import", str(FIXTURES / "loopback.mjs"),
               "--import", "./scripts/trends-test-register.mjs",
               "--test", "--test-concurrency=3", "--test-reporter=tap", *flags, *files]
    result = subprocess.run(command, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    stats = {key: int(value) for key, value in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$", result.stdout, re.M)}
    if result.returncode or not stats.get("pass") or (count and stats["pass"] != count) or stats.get("cancelled") or stats.get("todo"):
        failures = re.findall(r"^not ok \d+ - (.+)$", result.stdout, re.M)
        raise RuntimeError(f"{name} {revision}: {stats}; failing tests: {failures}")
    return {"suite": name, "source": revision, **stats}

def reference_csv(directory):
    source = "e6cb4320b003059fd66dbacfe8ce3341c6f495a9:lib/dashboard/ofr-fsi-published.json"
    lines = json.loads(git("cat-file", "blob", source))["csv"].splitlines()
    csv = ("\n".join([lines[0], *(line for line in lines[1:] if line[:10] <= "2026-11-20")]) + "\n").encode()
    if hashlib.sha256(csv).hexdigest() != "14b7a27bfceef7079a4d790dc548ee9295c9000d69cc3e0864330a87fe9800b3":
        raise ValueError("The archived OFR fixture does not match the independent reference")
    fixture = directory / "ofr.csv"
    fixture.write_bytes(csv)
    return fixture


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    args.output.parent.mkdir(exist_ok=True, parents=True)
    results = []
    head = git("rev-parse", "HEAD").decode().strip()
    with tempfile.TemporaryDirectory(prefix="dashboard-history-") as raw:
        temp = Path(raw)
        # Historical tests read further source blobs from their pinned Git revisions.
        git_dir = git("rev-parse", "--absolute-git-dir").decode().strip()
        env = dict(os.environ, GIT_DIR=git_dir)
        try:
            for name, revision, files, count in LANES:
                target = temp / name
                for file in (FIXTURES / (name + "-files.txt")).read_text().splitlines():
                    destination = target / file
                    if not destination.resolve().is_relative_to(target.resolve()):
                        raise ValueError("Unsafe fixture path")
                    destination.parent.mkdir(exist_ok=True, parents=True)
                    destination.write_bytes(git("cat-file", "blob", revision + ":" + file, env=env))
                (target / "node_modules").symlink_to(ROOT / "node_modules", target_is_directory=True)
                results.append(run(name, revision, target, [DASH + file for file in files], count, env))
            historical_files = {DASH + file for _, _, files, _ in LANES for file in files}
            current = sorted(str(path.relative_to(ROOT)) for scope in ("lib/dashboard", "lib/dashboard/adapters", "lib/operations")
                             for path in (ROOT / scope).glob("*.test.*") if str(path.relative_to(ROOT)) not in historical_files)
            current += ["lib/reports/weekly-report-editorial.test.mjs", "lib/reports/english-november-edition.test.mjs"]
            current_env = dict(os.environ, OFR_FSI_AUDIT_FILE=str(reference_csv(temp)))
            results.append(run("current", head, ROOT, current, None, current_env))
            subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--experimental-strip-types",
                            str(FIXTURES / "public-isolation.mjs")], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            results.append({"suite": "current-public-isolation", "source": head, "routes": 4, "retiredDependencies": 0})
        finally:
            args.output.write_text(json.dumps({"candidate": head, "completedSuites": results}, indent=2) + "\n")

if __name__ == "__main__":
    main()
