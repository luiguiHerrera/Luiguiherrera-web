"""Compare the web's actual JSONL observations to the independent synthetic Decimal corpus."""
import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import tempfile
from collections import Counter, defaultdict
from copy import deepcopy
from decimal import Decimal as D, getcontext
from itertools import zip_longest
from pathlib import Path

getcontext().prec = 90
AUDITED = "ff0debce14b70ddac0e4482b93bb2ba02e5ee55f"
HASHES = {
    "class": "3e22002cf1b58398697fd0d9f738ab9ab64b8cf54e05ad8bbb3c0fbdfd29de73",
    "paired": "c4d46b221a011c8325793cd5282b652f9ea6de040a49091ece7ffd21f5106f9c",
    "money": "7f0eb7c434e66f7cdcc4460bb43c44afbcfabbdcd82bfa5d91747cc9decda236",
}
V1_CLASS = "ffb795d11a0683bb49d4d910e6524768d35e5d5d65d2e943510ab161b115ebd4"
COUNTS = {"money":10_000, "class":10_000, "paired":2}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Results:
    def __init__(self):
        self.numeric = 0
        self.categorical = 0
        self.case_failures = Counter()
        self.categorical_failures = Counter()
        self.numeric_failures = Counter()
        self.maximum_absolute = defaultdict(lambda: D(0))
        self.maximum_relative = defaultdict(lambda: D(0))
        self.examples = []
        self.failure_modes = Counter()

    def compare(self, item, response):
        errors = []
        expected = item["expected"]

        def category(key, actual, wanted):
            self.categorical += 1
            if type(actual) != type(wanted) or actual != wanted:
                self.categorical_failures[key] += 1
                errors.append([key, actual, wanted])

        def number(key, actual, wanted):
            self.numeric += 1
            if not isinstance(actual, (float, int)) or not math.isfinite(actual):
                self.numeric_failures[key] += 1
                errors.append([key, actual, wanted])
                return
            # Reconstruct the binary64 bit value, not its rounded JSON decimal spelling.
            target = D(wanted)
            absolute = abs(D.from_float(float(actual)) - target)
            self.maximum_absolute[key] = max(self.maximum_absolute[key], absolute)
            if target:
                self.maximum_relative[key] = max(self.maximum_relative[key], absolute / abs(target))
            # The output must approximate the independently computed decimal to <= 2 binary ULP.
            # This tolerance applies only to reporting doubles. It never changes an accounting decision.
            if absolute > D(2) * D.from_float(math.ulp(float(target))):
                self.numeric_failures[key] += 1
                errors.append([key, actual, wanted])

        for key in ("status", "eligible", "ledgerAccepted", "stockIncluded"):
            if key in expected:
                category(key, response.get(key), expected[key])
        for key in ("reconstructed", "difference", "declared", "ledgerTotal", "ledgerNative"):
            if key in expected:
                number(key, response.get(key), expected[key])
        if "controls" in expected:
            rows = response.get("controls", [])
            for control in expected["controls"]:
                matches = [r for r in rows if r.get("line") == control["line"]]
                category("controlWitnessCount", len(matches), 1)
                if len(matches) != 1:
                    continue
                actual = matches[0]
                for key in ("label", "status"):
                    if control.get(key) is not None:
                        category("control." + key, actual.get(key), control[key])
                for key in ("actual", "declared", "difference"):
                    if key in control:
                        number("control." + key, actual.get(key), control[key])
        if errors:
            self.case_failures[item["family"]] += 1
            self.failure_modes[item["mode"]] += 1
            if len(self.examples) < 20:
                self.examples.append(dict(id=item["id"], mode=item["mode"], errors=errors[:12]))
        return errors

    def summary(self):
        return dict(caseDivergences=dict(self.case_failures),
                    categoricalChecks=self.categorical, numericChecks=self.numeric,
                    categoricalDiscrepancies=dict(self.categorical_failures),
                    numericalDiscrepancies=dict(self.numeric_failures),
                    maximumAbsoluteErrors={k:str(v) for k, v in self.maximum_absolute.items()},
                    maximumRelativeErrors={k:str(v) for k, v in self.maximum_relative.items()},
                    modesWithDivergences=dict(self.failure_modes), examples=self.examples)


def check_mutants(samples):
    """Alter observed outputs, never the oracle, to prove distinct failure paths are monitored."""
    tests = {
        "certify-umbrella-without-child-witnesses": ("umbrella", lambda r: r.update(status="RECONCILED", eligible=True)),
        "aggregate-away-compensated-classes": ("offset-empty", lambda r: r.update(status="RECONCILED", eligible=True)),
        "drop-class-evidence": ("matched", lambda r: r["controls"].pop()),
        "class-discrepancy-sign-reversed": ("offset", lambda r: flip(r, "Stock")),
        "unknown-category-certified": ("unknown", lambda r: r.update(status="RECONCILED", eligible=True)),
        "inclusive-boundary-rejected": ("lower-on", lambda r: r.update(ledgerAccepted=False)),
        "one-step-outside-accepted": ("upper-out", lambda r: r.update(eligible=True, ledgerAccepted=True)),
        "fx-conversion-omitted": ("converted", lambda r: r.update(ledgerTotal=r["ledgerNative"])),
        "lost-precision-fine-quote": ("fine-outside", lambda r: r.update(stockIncluded=True)),
        "underflowed-position-admitted": ("conversion-underflow", lambda r: r.update(eligible=True)),
        "wrong-NAV-difference": ("material-nav", lambda r: r.update(difference=0)),
        "unrelated-cash-widens-class-bound": ("subtotal-out", lambda r: r.update(eligible=True)),
    }
    outcomes = {}
    for name, (mode, mutation) in tests.items():
        item, observed = samples[mode]
        if Results().compare(item, observed):
            outcomes[name] = "ORIGINAL_FAILED"
            continue
        changed = deepcopy(observed)
        mutation(changed)
        outcomes[name] = "DETECTED" if Results().compare(item, changed) else "SURVIVED"
    return outcomes


def flip(result, label):
    control = next(row for row in result["controls"] if row["label"] == label)
    control["difference"] = -control["difference"]


def source_mutants(tree, samples):
    """Run two real, localized source mutations in isolated copies of the release, through CSV intake."""
    recipes = [
        ("portfolio-NAV-alone-certifies-children", "broker-reconciliation.ts",
         r"completeEligible:\s*status === 'RECONCILED' \|\| status === 'NAV_UNAVAILABLE'",
         "completeEligible: navStatus === 'RECONCILED' || navStatus === 'NAV_UNAVAILABLE'", "offset-empty", "eligible"),
        ("any-measurable-product-passes", "ledger-money.ts",
         r"if \(comparison\?\.classification !== 'WITHIN_AMOUNT_PRECISION'\) return null;",
         "if (!comparison) return null;", "upper-out", "ledgerAccepted"),
    ]
    outcomes = {}
    runner = Path(__file__).with_name("pfl-closure-observe.mjs").resolve()
    for name, file_name, original_pattern, altered_text, mode, observed_field in recipes:
        item, original_result = samples[mode]
        if Results().compare(item, original_result):
            outcomes[name] = dict(outcome="ORIGINAL_FAILED")
            continue
        with tempfile.TemporaryDirectory(prefix="pfl-mutant-") as dirname:
            sandbox = Path(dirname)
            target = sandbox / "lib" / "portfolio-fragility"
            shutil.copytree(tree / "lib" / "portfolio-fragility", target)
            path = target / file_name
            original_sha = digest(path)
            mutated, matches = re.subn(original_pattern, altered_text, path.read_text(encoding="utf-8"))
            if matches != 1:
                raise RuntimeError(f"source mutation {name} has {matches} matching source locations")
            path.write_text(mutated, encoding="utf-8")
            for family in HASHES:
                # The exact frozen witness traverses the public CSV/ledger path in its mutant tree.
                fixture = json.dumps(item) + "\n" if item["family"] == family else ""
                (sandbox / (family + ".jsonl")).write_text(fixture, encoding="ascii")
            subprocess.run(["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", str(runner),
                            str(sandbox), str(sandbox), "mutant"], check=True)
            actual = json.loads((sandbox / ("mutant-" + item["family"] + ".jsonl")).read_text())
            differences = Results().compare(item, actual)
            detected = any(name == observed_field for name, _, _ in differences)
            outcomes[name] = dict(outcome="DETECTED" if detected else "SURVIVED", witness=item["id"],
                                  file=file_name, sourceSha256=original_sha, mutantSha256=digest(path),
                                  disagreements=differences)
    return outcomes


def verify(args):
    stats = Results()
    v1_stats = Results()
    draft_file = args.directory / "class-v1.jsonl"
    if digest(draft_file) != V1_CLASS:
        raise ValueError("the archived first class oracle must remain reproducible")
    revised_cases = 0
    counts = Counter()
    coverage = defaultdict(Counter)
    samples = {}
    observations_sha = {}
    decisions = defaultdict(Counter)
    reproductions = {}
    for family, expected_digest in HASHES.items():
        corpus = args.directory / (family + ".jsonl")
        observed = args.directory / (args.prefix + "-" + family + ".jsonl")
        if digest(corpus) != expected_digest:
            raise ValueError(f"{family}: generated fixture SHA differs from published frozen evidence")
        observations_sha[family] = digest(observed)
        with corpus.open(encoding="ascii") as inputs, observed.open(encoding="utf-8") as outputs:
            for index, (source_line, output_line) in enumerate(zip_longest(inputs, outputs)):
                if not source_line or not output_line:
                    raise ValueError(f"incomplete {family} evidence at row {index}")
                source, actual = json.loads(source_line), json.loads(output_line)
                key = f"{family}-{index:05d}"
                if source["id"] != key or actual["id"] != key or source["family"] != family:
                    raise ValueError(f"unmatched source/actual evidence at {key}")
                stats.compare(source, actual)
                if family == "class":
                    draft = deepcopy(source)
                    if source["mode"] == "umbrella":
                        draft["expected"].update(status="RECONCILED", eligible=True)
                        revised_cases += 1
                    v1_stats.compare(draft, actual)
                for flag in ("eligible", "ledgerAccepted"):
                    if flag not in source["expected"]:
                        continue
                    expected = source["expected"][flag]
                    observed_flag = actual.get(flag)
                    outcome = ("correct" if expected is observed_flag else
                               "falseAcceptance" if observed_flag is True else "falseRejection")
                    decisions[family + "." + flag][outcome] += 1
                counts[family] += 1
                coverage[family + "Scenarios"][source["mode"]] += 1
                coverage[family + "Currencies"][source["currency"]] += 1
                samples.setdefault(source["mode"], (source, actual))
                if key in ("class-00000", "money-00004"):
                    reproductions[key] = {k:actual[k] for k in ("status", "eligible", "ledgerAccepted", "reconstructed")}
        if counts[family] != COUNTS[family]:
            raise ValueError(f"{family}: expected {COUNTS[family]}, received {counts[family]}")
    if args.baseline:
        a, b = reproductions["class-00000"], reproductions["money-00004"]
        reproduced = a["status"] == "RECONCILED" and a["eligible"] and a["reconstructed"] == 1100 and (
            b["status"] == "RECONCILED" and b["eligible"] and not b["ledgerAccepted"])
        passed = bool(reproduced and all(stats.case_failures[f] > 0 for f in HASHES))
        mutations, source_mutations = {}, {}
    else:
        mutations = check_mutants(samples)
        source_mutations = source_mutants(args.source_tree.resolve(), samples)
        passed = (not stats.case_failures and all(s == "DETECTED" for s in mutations.values())
                  and all(s["outcome"] == "DETECTED" for s in source_mutations.values()))
    prior = dict(version="v1", classCorpusSha256=V1_CLASS, stricterCombinedOnlyCases=revised_cases,
                 unchanged="provider inputs, per-class amounts, NAV, class comparison and all money cases",
                 v1OnSameImplementation=v1_stats.summary())
    report = dict(version="2", priorClassScopeReview=prior, oracle="Python Decimal, 90 significant digits", nature="SYNTHETIC",
                  baseline=args.baseline, sourceCommit=args.sha, auditedCommit=AUDITED,
                  seeds={"class":2026120102, "money":2026120103}, corpusSha256=HASHES,
                  observationsSha256=observations_sha, cases=dict(counts), coverage=dict(coverage),
                  numericExportTolerance="2 binary64 ULP of the independent reference",
                  categoricalTolerance=0, decisionCounts=dict(decisions), reproductions=reproductions, mutationResults=mutations, sourceMutationResults=source_mutations,
                  passed=passed, **stats.summary())
    print(json.dumps(report, indent=2))
    return passed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("prefix")
    parser.add_argument("sha")
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--source-tree", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    if args.baseline and args.sha != AUDITED:
        parser.error("baseline must use the exact audited commit")
    raise SystemExit(0 if verify(args) else 1)
