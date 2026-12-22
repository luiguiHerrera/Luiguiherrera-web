"""Offline investigation; write only counts and attribution, never raw vendor or issuer inputs."""
import argparse
from datetime import date
import hashlib
import json
import math
from pathlib import Path

SYMBOLS = ("SPY","QQQ","TLT","GLD","EWJ","FXI","XLK","VEA","BND","DBC")
WINDOWS = {"5Y":("2021-11-30","2026-11-30"), "10Y":("2016-11-30","2026-11-30"), "20Y":("2006-11-30","2026-11-30"),
           "GFC":("2007-10-09","2009-03-09"), "COVID":("2020-02-19","2020-03-23"),
           "2022":("2022-01-03","2022-12-30"), "2024+":("2024-01-02","2026-11-30")}


def inspect(directory, calendar, review_date):
    session_file = calendar.read_bytes()
    sessions = session_file.decode().splitlines()
    if not (sessions == sorted(set(sessions)) and sessions[0] == WINDOWS["20Y"][0] and sessions[-1] == WINDOWS["20Y"][1]):
        raise ValueError("Invalid reference calendar")
    output = {"schema":"pfl-etfiq-window-survey/1", "reviewDate":review_date, "edition":"2026-11-30",
              "referenceCalendar":"exchange_calendars 4.11.3 XNYS; comparison only",
              "referenceSha256":hashlib.sha256(session_file).hexdigest(),"windows":WINDOWS, "sources":[]}
    for ticker in SYMBOLS:
        contents = (directory / (ticker + ".json")).read_bytes()
        data = json.loads(contents)
        dates = data["dates"]
        if not (data["ticker"] == ticker and data["asOf"] == data["last"] == "2026-11-30" and
                data["first"] == dates[0] and data["last"] == dates[-1] and dates == sorted(set(dates)) and
                len(dates) == data["count"] == len(data["tri"]) and all(isinstance(v,(int,float)) and math.isfinite(v) and v > 0 for v in data["tri"]) and
                data["source"]["tri"] == "ETFIQ" and "tri" in data["cite"]["etfiq_fields"]):
            raise ValueError("Changed source " + ticker)
        windows = {}
        for label,(start,end) in WINDOWS.items():
            expected = {d for d in sessions if max(start,data["first"]) <= d <= end}
            observed = {d for d in dates if start <= d <= end}
            windows[label] = {"startedByWindow":data["first"] <= start, "observed":len(observed),
                              "expectedSinceFirstObservation":len(expected), "missing":sorted(expected-observed),
                              "unexpected":sorted(observed-expected)}
        output["sources"].append({"ticker":ticker, "etfiqUrl":"https://etfiq.com/funds/" + ticker.lower(),
                                  "first":data["first"], "last":data["last"], "observations":data["count"],
                                  "originalSha256":hashlib.sha256(contents).hexdigest(), "sourceChecks":data["checks"], "windows":windows})
    output["notes"] = ["Only ETFIQ-derived checks and coverage. Licence https://etfiq.com/license/.",
                       "Calendar coverage does not establish historical venue, share class or corporate action arithmetic.",
                       "Latest retrospectively revised data does not reconstruct the vintage previously known to market participants."]
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_directory", type=Path)
    parser.add_argument("calendar", type=Path)
    parser.add_argument("--reviewed", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    print(json.dumps(inspect(args.raw_directory,args.calendar,args.reviewed.isoformat()), indent=2))
