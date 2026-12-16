"""Reproduce the fixed ETFIQ edition. Only ETFIQ's attributed derived TRI is published."""
import argparse
import hashlib
import json
import math
import subprocess
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

START = date(2024, 1, 2)
END = date(2026, 11, 30)
PROFILE = "pfl-etfiq-us-tri/0.1.0-candidate"
LICENSE = "https://etfiq.com/license/"
TRI_BASIS = "ETFIQ total return index, 100 on the first day, distributions reinvested on the ex-date"
LISTINGS = {
    "SPY": ("US78462F1030", "ARCX", "SPDR S&P 500 ETF Trust"),
    "QQQ": ("US46090E1038", "XNAS", "Invesco QQQ Trust"),
    "TLT": ("US4642874329", "XNAS", "iShares 20+ Year Treasury Bond ETF"),
    "GLD": ("US78463V1070", "ARCX", "SPDR Gold Shares"),
    "EWJ": ("US46434G8226", "ARCX", "iShares MSCI Japan ETF"),
    "FXI": ("US4642871846", "ARCX", "iShares China Large-Cap ETF"),
}
# Scheduled full US equity market closures and the exceptional 2025 national day of mourning.
# The issuance note links the published calendars. Early closes remain usable EOD sessions.
CLOSED = """
2024-01-15 2024-02-19 2024-03-29 2024-05-27 2024-06-19 2024-07-04 2024-09-02 2024-11-28 2024-12-25
2025-01-01 2025-01-09 2025-01-20 2025-02-17 2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25
2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26
""".split()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


class Identifiers(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []

    def handle_data(self, data):
        if data.strip():
            self.items.append(data.strip())

    def values(self, name):
        return {value for label, value in zip(self.items, self.items[1:]) if label == name}


def sessions():
    return [day.isoformat() for i in range((END - START).days + 1)
            if (day := START + timedelta(days=i)).weekday() < 5 and day.isoformat() not in CLOSED]


def extract(symbol, raw, fund_page, grid, end=END):
    isin, mic, name = LISTINGS[symbol]
    data = json.loads(raw)
    credit = data["cite"]
    url = f"https://etfiq.com/funds/{symbol.lower()}"
    require(data["schemaVersion"] == 1 and data["ticker"] == symbol and data["name"] == name, "listing")
    ids = Identifiers()
    ids.feed(fund_page.decode())
    require(ids.values("ISIN") == {isin} and ids.values("CUSIP") == {isin[2:-1]}, "instrument identifiers")
    require(data["asOf"] == credit["as_of"] == end.isoformat() and data["last"] == end.isoformat(), "edition")
    require(credit["publisher"] == "ETFIQ" and credit["page"] == url and credit["license"] == LICENSE
            and credit["class"] == "mixed" and "tri" in credit["etfiq_fields"]
            and "checks" in credit["etfiq_fields"] and "tri" not in credit["vendor_fields"]
            and "tri" not in credit.get("issuer_fields", []) and "close" in credit["vendor_fields"], "field rights")
    require(data["source"]["tri"] == "ETFIQ" and data["triBasis"] == TRI_BASIS
            and data["closeBasis"].endswith("in dollars"), "basis or currency")
    dates, levels = data["dates"], data["tri"]
    require(len(dates) == len(levels) == data["count"] and dates == sorted(set(dates))
            and dates[0] == data["first"] and dates[-1] == data["last"], "source dates")
    published = [(day, level) for day, level in zip(dates, levels) if START.isoformat() <= day <= end.isoformat()]
    require([d for d, _ in published] == grid, "missing or unexpected session")
    require(all(type(v) in (float, int) and math.isfinite(v) and v > 0 for _, v in published), "TRI levels")
    checks = data["checks"]
    divs, issuer = checks["vendorAdjusted"], checks["issuerCloses"]
    require(all(type(divs[k]) is int and divs[k] >= 0 for k in ("dividends", "missing", "differs")), "adjustment checks")
    require(issuer is None or all(type(issuer[k]) is int and issuer[k] >= 0 for k in ("compared", "agree"))
            and issuer["agree"] <= issuer["compared"], "issuer checks")
    flags = []
    if divs["missing"] or divs["differs"]:
        flags.append("DISTRIBUTION_CHECK_UNRESOLVED")
    if issuer and issuer["compared"] != issuer["agree"]:
        flags.append("ISSUER_CLOSE_CHECK_UNRESOLVED")
    return {"ticker": symbol, "isin": isin, "mic": mic, "currency": "USD", "attribution": url,
            "upstreamSha256": hashlib.sha256(raw).hexdigest(),
            "identityPageSha256": hashlib.sha256(fund_page).hexdigest(),
            "quality": {"distributionEvents": divs["dividends"], "missing": divs["missing"], "differ": divs["differs"],
                        "issuerClosesCompared": issuer["compared"] if issuer else None,
                        "issuerClosesAgree": issuer["agree"] if issuer else None},
            "limitations": flags, "tri": [level for _, level in published]}


def bind_spy_review(record, report_bytes):
    # The check uses issuer distributions and the exact private source edition.
    # A different edition, interval, warning or input requires a new review.
    digest = hashlib.sha256(report_bytes).hexdigest()
    require(digest == "d6baab931ecb7a61b6395fe658d2e68197f901bdd5881d4660045aeaaac87084", "unreviewed SPY receipt")
    report = json.loads(report_bytes)
    require(record["ticker"] == "SPY" and record["limitations"] == ["DISTRIBUTION_CHECK_UNRESOLVED"]
            and record["upstreamSha256"] == report["sources"]["tri_sha256"]
            and report["scope"] == {"start": str(START), "end": str(END), "valuations": len(sessions())}
            and report["days_tested"] == len(sessions()) - 1 and not report["dates_outside_endpoint_rounding"],
            "SPY review does not cover this edition")
    record["windowReview"] = {"protocol": report["protocol"], "sha256": digest, "returns": report["days_tested"]}


def build(directory, acquired):
    moment = datetime.fromisoformat(acquired.replace("Z", "+00:00"))
    require(acquired.endswith("Z") and END <= moment.date() <= datetime.now(timezone.utc).date(), "acquisition date")
    grid = sessions()
    records = [extract(s, (directory / (s + ".json")).read_bytes(), (directory / (s + "-listing.html")).read_bytes(), grid)
               for s in LISTINGS]
    report = Path(__file__).resolve().parents[1] / "docs/research/pfl-spy-source-check-20261201.json"
    bind_spy_review(next(row for row in records if row["ticker"] == "SPY"), report.read_bytes())
    return {"profile": PROFILE, "publisher": "ETFIQ", "license": LICENSE, "edition": END.isoformat(),
            "acquiredUtc": acquired, "first": grid[0], "last": grid[-1], "calendar": "WEEKDAYS",
            "closedDates": CLOSED, "dates": grid, "series": records}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_directory", type=Path, help="Private working directory outside the site/repository")
    parser.add_argument("output", type=Path, help="Only the derived and attributed public package")
    parser.add_argument("--acquired", required=True, help="Actual UTC acquisition instant of the fixed sources")
    parser.add_argument("--fetch", action="store_true", help="Download the fixed universe. Other editions fail validation.")
    args = parser.parse_args()
    require(not args.raw_directory.resolve().is_relative_to(Path(__file__).resolve().parents[1]), "keep upstream files outside git")
    if args.fetch:
        args.raw_directory.mkdir(parents=True, exist_ok=True)
        for symbol in LISTINGS:
            for suffix, url in [(".json", f"https://etfiq.com/data/series/{symbol.lower()}.json"),
                                ("-listing.html", f"https://etfiq.com/funds/{symbol.lower()}")]:
                subprocess.run(["curl", "--fail", "--silent", "--show-error", "--max-time", "40", "--max-filesize", "8000000",
                                "--output", str(args.raw_directory / (symbol + suffix)), url], check=True)
    pack = build(args.raw_directory, args.acquired)
    content = (json.dumps(pack, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()
    args.output.write_bytes(content)
    print(hashlib.sha256(content).hexdigest(), args.output.name, len(pack["dates"]), "sessions")


if __name__ == "__main__":
    main()
