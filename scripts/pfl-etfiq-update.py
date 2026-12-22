"""Acquire the fixed public universe, verify it, and stage an immutable candidate outside the site."""
import argparse
import re
from datetime import date, datetime, time, timedelta, timezone
from decimal import localcontext
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo


def module(filename):
    spec = importlib.util.spec_from_file_location(filename, Path(__file__).with_name(filename + ".py"))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


source = module("portfolio-fragility-etfiq-pack")
spy = module("portfolio-fragility-spy-source-check")
require = source.require
ROOT = Path(__file__).resolve().parents[1]
PIN = ROOT / "lib/portfolio-fragility/etfiq-release.json"
LEGAL_HASH = {
    "license": "1f25e7846ab1cf82127c2dfdd876fc1dacacfddc00697c3ff16c65873976ef4b",
    "terms": "29d39f9b33ecdf280a8f1d85c901eeea83c684a25da63bc674287c02f8f4b435",
}
CLOSED = sorted(set(source.CLOSED + """2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26
2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24""".split()))
EARLY = """2024-07-03 2024-11-29 2024-12-24 2025-07-03 2025-11-28 2025-12-24
2026-11-27 2026-12-24 2027-11-26""".split()
FIGIS = {"SPY":"BBG000BDTF76", "QQQ":"BBG000BSWN45", "TLT":"BBG000BJL314",
         "GLD":"BBG000CRGBW9", "EWJ":"BBG000BK3C11", "FXI":"BBG000Q8RY81"}
ET = ZoneInfo("America/New_York")
MAX_RAW = 8_000_000


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


def request(url, payload=None):
    command = ["curl", "--disable", "--fail", "--silent", "--show-error", "--proto", "=https",
               "--max-time", "40", "--max-filesize", str(MAX_RAW)]
    # Only the single fixed six-instrument mapping goes to OpenFIGI. All URLs are controlled here.
    if payload is not None:
        command += ["--header", "Content-Type: application/json", "--data-binary", "@-"]
    response = subprocess.run(command + [url], input=payload, stdout=subprocess.PIPE, check=True).stdout
    require(0 < len(response) <= MAX_RAW, "Empty or oversized response")
    return response


def verify_rights(documents):
    for name in LEGAL_HASH:
        html = documents[name].decode("utf-8")
        parser = source.Identifiers()
        parser.feed(html[html.index("<main "):html.index('<section id="s-questions"')])
        require(sha("\n".join(parser.items).encode()) == LEGAL_HASH[name], "ETFIQ legal text changed: " + name)
    parser = source.Identifiers()
    parser.feed(documents["data"].decode("utf-8"))
    require("No rate limit and no key. Please cache: files change once a night." in parser.items,
            "ETFIQ acquisition limits require review")


def mapping_jobs():
    # OpenFIGI uses the XNMS Nasdaq Global Market segment for these two listings (operating MIC XNAS).
    return [{"idType":"ID_ISIN", "idValue":isin, "micCode":"XNMS" if mic == "XNAS" else mic, "currency":"USD"}
            for isin, mic, _ in source.LISTINGS.values()]


def verify_mappings(raw):
    results = json.loads(raw)
    require(isinstance(results, list) and len(results) == len(FIGIS), "Incomplete listing map")
    for (symbol, figi), result in zip(FIGIS.items(), results):
        entries = result.get("data", [])
        require(len(entries) == 1, "Ambiguous listing: " + symbol)
        row = entries[0]
        require(row.get("ticker") == symbol and row.get("figi") == figi and row.get("securityType") == "ETP",
                "Changed listing identity: " + symbol)


def expected_grid(end):
    require(source.START <= end <= date(2027, 12, 31), "Unreviewed US exchange calendar horizon")
    return [day.isoformat() for i in range((end - source.START).days + 1)
            if (day := source.START + timedelta(days=i)).weekday() < 5 and day.isoformat() not in CLOSED]


def verify_vintage(end, moment):
    local = moment.astimezone(ET)
    latest = expected_grid(local.date() - timedelta(days=1))[-1]
    require(end.isoformat() >= latest, "Stale source: latest completed prior session " + latest)
    latest_allowed = datetime.combine(end, time(13 if end.isoformat() in EARLY else 16), ET)
    require(latest_allowed <= local, "Future or incomplete session")


def compare_prior(old, dates, records):
    require(old["dates"] == dates[:len(old["dates"])], "Previously admitted session grid changed")
    old_by_symbol = {r["ticker"]:r for r in old["series"]}
    require(set(old_by_symbol) == set(source.LISTINGS), "Prior edition universe changed")
    for record in records:
        prior = old_by_symbol[record["ticker"]]
        for field in ("isin", "mic", "currency", "attribution"):
            require(prior[field] == record[field], "Changed listing " + record["ticker"])
        for day, old_level, level in zip(old["dates"], prior["tri"], record["tri"]):
            require(old_level == level, "Prior TRI revision: " + record["ticker"] + " " + day)
        if old["edition"] == dates[-1]:
            require(prior["upstreamSha256"] == record["upstreamSha256"], "Source revision within an edition: " + record["ticker"])


def bind_review(record, dates, evidence):
    review = json.loads(evidence)
    require(review.get("protocol") == "SPY_ETFIQ_TRI_ISSUER_EX_DATE_REVIEW/1" and
            review.get("scope") == {"start":dates[0], "end":dates[-1], "valuations":len(dates)} and
            review.get("days_tested") == len(dates)-1 and review.get("dates_outside_endpoint_rounding") == [],
            "SPY review does not cover this edition")
    require(review["sources"]["tri_sha256"] == record["upstreamSha256"] and
            review["sources"]["issuer_cusip"] == "78462F103" and re.fullmatch("[0-9a-f]{64}", review["sources"]["issuer_sha256"]) and
            isinstance(review.get("issuer_evidence_through"), str) and review["issuer_evidence_through"] >= dates[-1], "Unbound or stale SPY review")
    record["windowReview"] = {"protocol":review["protocol"], "sha256":sha(evidence), "returns":review["days_tested"]}


def stage(raw_dir, release, old, moment, identity, documents, issuer_file=None):
    verify_rights(documents)
    verify_mappings(identity)
    first_source = json.loads((raw_dir / "SPY.json").read_bytes())
    end = date.fromisoformat(first_source["asOf"])
    verify_vintage(end, moment)
    dates = expected_grid(end)
    require(dates[-1] == end.isoformat(), "Edition is not an exchange session")
    records = [source.extract(s, (raw_dir / (s + ".json")).read_bytes(), (raw_dir / (s + "-listing.html")).read_bytes(),
                              dates, end=end) for s in source.LISTINGS]
    compare_prior(old, dates, records)
    acquisition = moment.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    report = {"schema":"pfl-etfiq-maintenance/1", "checkedUtc":acquisition, "sourceEdition":str(end),
              "previousEdition":release["edition"], "previousSha256":release["sha256"],
              "sourceSha256":{r["ticker"]:r["upstreamSha256"] for r in records},
              "listingResponseSha256":sha(identity), "legalTextSha256":LEGAL_HASH,
              "calendarCoveredThrough":"2027-12-31", "observations":len(dates),
              "earlyCloses":[d for d in EARLY if dates[0] <= d <= dates[-1]],
              "previousSessionsComparedPerInstrument":len(old["dates"]), "changedPriorObservations":0}
    if old["edition"] == str(end):
        return {"receipt.json":encode(dict(report, status="UNCHANGED"))}

    files = {}
    for record in records:
        if record["ticker"] == "SPY" and record["limitations"] == ["DISTRIBUTION_CHECK_UNRESOLVED"]:
            reviewed_path = ROOT / "docs/research/pfl-etfiq-reviews" / (str(end) + ".json")
            if issuer_file is not None:
                with localcontext() as ctx:
                    ctx.prec = 70
                    review = spy.corroborate(raw_dir / "SPY.json", issuer_file, new_grid=dates)
                review["issuer_evidence_through"] = dates[-1]  # Enforced inside distribution_schedule.
                evidence = (json.dumps(review, indent=2) + "\n").encode()
            else:
                require(reviewed_path.is_file(), "Current SPY issuer distribution workbook or reviewed receipt required for new window")
                # The release maintainer reviews this dated file through source control. No URL or user input can select it.
                evidence = reviewed_path.read_bytes()
            bind_review(record, dates, evidence)
            files["spy-window-review.json"] = evidence
        if record["ticker"] in release["admitted"]:
            require(not record["limitations"] or "windowReview" in record, "New unresolved source check: " + record["ticker"])
        elif not record["limitations"]:
            # Clearing the alert upstream does not resolve the historical QQQ discrepancy by itself.
            record["limitations"].append("INDEPENDENT_ISSUER_REVIEW_PENDING")
    pack = {"profile":source.PROFILE, "publisher":"ETFIQ", "license":source.LICENSE, "edition":str(end),
            "acquiredUtc":acquisition, "first":dates[0], "last":dates[-1], "calendar":"WEEKDAYS",
            "closedDates":[d for d in CLOSED if dates[0] <= d <= dates[-1]], "dates":dates, "series":records}
    pack_bytes = encode(pack)
    require(len(pack_bytes) <= 200_000, "Edition exceeds browser capacity")
    manifest = dict(release, edition=str(end), first=dates[0], sessions=len(dates), acquiredUtc=acquisition,
                    sha256=sha(pack_bytes), bytes=len(pack_bytes))
    by_symbol = {r["ticker"]:r for r in records}
    manifest["spyWindowReturnsChecked"] = by_symbol["SPY"].get("windowReview", {}).get("returns", 0)
    qqq = by_symbol["QQQ"]["quality"]
    manifest["qqqIssuerCloses"] = {"compared":qqq["issuerClosesCompared"] or 0, "agree":qqq["issuerClosesAgree"] or 0}
    files["etfiq-tri-" + str(end) + ".json"] = pack_bytes
    files["etfiq-release.json"] = (json.dumps(manifest, indent=2) + "\n").encode()
    report.update(status="CANDIDATE", artifacts={name:sha(content) for name,content in files.items()})
    files["receipt.json"] = encode(report)
    return files


def run(output, issuer_file=None):
    output = output.resolve()
    require(not output.is_relative_to(ROOT) and not output.exists(), "Use a new staging directory outside the site")
    release = json.loads(PIN.read_bytes())
    prior = (ROOT / "public/pfl" / ("etfiq-tri-" + release["edition"] + ".json")).read_bytes()
    require(len(prior) == release["bytes"] and sha(prior) == release["sha256"], "Corrupt approved edition")
    require(issuer_file is None or not issuer_file.resolve().is_relative_to(ROOT), "Keep issuer data outside the repository")
    with TemporaryDirectory() as working:
        work = Path(working)
        documents = {key:request("https://etfiq.com/" + key + "/") for key in ("license", "terms", "data")}
        verify_rights(documents)
        identity = request("https://api.openfigi.com/v3/mapping", encode(mapping_jobs()))
        verify_mappings(identity)
        for symbol in source.LISTINGS:
            for name, url in [(symbol + ".json", "https://etfiq.com/data/series/" + symbol.lower() + ".json"),
                              (symbol + "-listing.html", "https://etfiq.com/funds/" + symbol.lower())]:
                (work / name).write_bytes(request(url))
        files = stage(work, release, json.loads(prior), datetime.now(timezone.utc), identity, documents, issuer_file)
        with TemporaryDirectory(dir=output.parent) as temp:
            bundle = Path(temp, "verified")
            bundle.mkdir()
            for name, data in files.items():
                (bundle / name).write_bytes(data)
            bundle.rename(output)
    print(files["receipt.json"].decode(), end="")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--issuer-workbook", type=Path, help="Local authorized SPY distribution schedule; never uploaded")
    args = parser.parse_args()
    run(args.output, args.issuer_workbook)
