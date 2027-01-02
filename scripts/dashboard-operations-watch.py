"""One independent read of production. Persist only bounded, sanitised incident state in Actions artifacts."""
import datetime as dt
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile

REPO = "luiguiHerrera/Luiguiherrera-web"
WORKFLOW = "dashboard-operations-watch.yml"
ORIGIN = "https://www.luiguiherrera.com/api/operations/status"
PROCESS = {"mcclellan", "ofr-fsi", "historical-risk", "capital-flows", "sector-models", "cboe-vx", "statistical-levels"}
INCIDENT = {"RETAINED", "PARTIAL", "FAILED", "MISSED", "UNAVAILABLE", "VERIFICATION_FAILED"}
HEALTHY = {"PUBLISHED", "UNCHANGED"}
STATUS = INCIDENT | HEALTHY | {"PENDING_SOURCE", "RUNNING"}
DAY = dt.timedelta(days=1)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def github(path):
    return subprocess.check_output(["gh", "api", "repos/" + REPO + "/" + path], stderr=subprocess.DEVNULL, timeout=18)


def iso(value):
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(dt.timezone.utc)


def previous(run_number, branch):
    runs = json.loads(github("actions/workflows/" + WORKFLOW + "/runs?branch=" + branch + "&per_page=30"))["workflow_runs"]
    runs = sorted((r for r in runs if r["run_number"] < run_number and r["status"] == "completed"
                   and r["conclusion"] != "skipped" and r["event"] in {"schedule", "workflow_dispatch"}),
                  key=lambda r: r["run_number"], reverse=True)
    incomplete = False
    for run in runs[:7]:
        matches = [a for a in json.loads(github(f"actions/runs/{run['id']}/artifacts"))["artifacts"]
                   if not a["expired"] and a["name"] == "web03-monitor-state" and a["size_in_bytes"] <= 100_000]
        if len(matches) != 1:
            # GitHub can mark the whole workflow successful when the opt-in job was skipped.
            jobs = json.loads(github(f"actions/runs/{run['id']}/jobs?per_page=10"))["jobs"]
            gated_off = bool(jobs) and all(j["conclusion"] == "skipped" for j in jobs)
            if not gated_off:
                incomplete = True
            continue
        data = github(f"actions/artifacts/{matches[0]['id']}/zip")
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if archive.namelist() != ["state.json"] or archive.getinfo("state.json").file_size > 64_000:
                raise ValueError("Invalid archive")
            state = json.loads(archive.read("state.json"))
        if state["version"] != 1 or state["runId"] != run["id"] or not isinstance(state["incidents"], dict):
            raise ValueError("Wrong previous run")
        if not set(state["incidents"]) <= PROCESS | {"supervisor"}:
            raise ValueError("Unknown process")
        return state, incomplete
    return None, incomplete


def incident_row(name, cause):
    return {"process": name, "status": "VERIFICATION_FAILED", "cause": cause, "impact": "Verification is incomplete.",
            "intervention": True, "expected": None, "visible": None}


def fetch_report(secret, observation=None):
    if not secret:
        raise ValueError("Missing credentials")
    req = urllib.request.Request(ORIGIN, headers={"Authorization": "Bearer " + secret, "Accept": "application/json"})
    with urllib.request.build_opener(NoRedirect).open(req, timeout=70) as response:
        if response.status != 200 or response.headers.get_content_type() != "application/json":
            raise ValueError("Unreadable report")
        body = response.read(100_001)
        if len(body) > 100_000:
            raise ValueError("Report too large")
    report = json.loads(body)
    rows = report["processes"]
    instant = dt.datetime.now(dt.timezone.utc)
    age = (instant - iso(report["checkedAt"])).total_seconds()
    if (report.get("version") != 1 or not re.fullmatch(r"[a-f0-9]{40}", report.get("commit", ""))
            or not -60 <= age <= 300 or len(rows) != len(PROCESS) or {r["process"] for r in rows} != PROCESS):
        raise ValueError("Invalid inspection")
    if observation is not None:
        observation["spot"] = report.get("vixSpot")
    return rows


def transitions(prior, rows):
    """Pending/unknown scope retains an open incident until positive evidence of recovery."""
    incidents = dict(prior)
    events = []
    for row in rows:
        key, status = row["process"], row["status"]
        if key not in PROCESS | {"supervisor"} or status not in STATUS:
            raise ValueError("Invalid process observation")
        cause = row.get("cause") or "UNSPECIFIED"
        affected = sorted(row.get("affected") or [])
        if (not re.fullmatch(r"[A-Z0-9_]{1,60}", cause) or len(affected) > 40 or
                any(not re.fullmatch(r"[A-Za-z0-9.-]{1,22}", s) for s in affected)):
            raise ValueError("Invalid incident metadata")
        fingerprint = [status, cause, affected]
        if status in INCIDENT and incidents.get(key) != fingerprint:
            events.append(("changed" if key in incidents else "opened", row))
            incidents[key] = fingerprint
        elif status in HEALTHY and key in incidents:
            events.append(("recovered", row))
            incidents.pop(key)
    return incidents, events


def session(value):
    if value is None:
        return "unknown"
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Invalid date")
    return dt.date.fromisoformat(value).isoformat()


def code(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Z0-9_]{1,60}", value):
        raise ValueError("Invalid category")
    return value


def open_summary(old, state, rows, today):
    """Track process continuity, not the age of a particular error or market observation."""
    prior = old or {}
    seen, lines = {}, []
    current = {row["process"]: row for row in rows}
    for key, (status, cause, affected) in sorted(state.items()):
        # v1 artifacts did not record first sighting. The previous scan is a lower bound.
        start = today
        if key in prior.get("incidents", {}):
            start = dt.date.fromisoformat(prior.get("since", {}).get(key) or prior.get("checkedAt", today.isoformat())[:10])
        if start > today:
            raise ValueError("Invalid observation history")
        seen[key] = start.isoformat()
        row = current.get(key, {})
        checks = row.get("checks") or {}
        visible = session(row.get("visible"))
        age = f"{(today - dt.date.fromisoformat(visible)).days}d" if visible != "unknown" else "unknown"
        line = (f"{key} · OPEN {code(status)} / {code(cause)} · observed since at least {start} ({(today-start).days}d)"
                f" · expected {session(row.get('expected'))} · visible {visible} (age {age})"
                f" · scan {code(row.get('status', 'UNVERIFIED'))}")
        if affected:
            if len(affected) > 40 or any(not re.fullmatch(r"[A-Za-z0-9.-]{1,22}", s) for s in affected):
                raise ValueError("Invalid affected instruments")
            line += " · affected " + ", ".join(affected)
        if checks.get("producerStatus"):
            line += " · receipt " + code(checks["producerStatus"])
        stages = checks.get("stages") or {}
        if stages:
            for name in ("sourceChecked","acquired","validated","persisted","published","readBack"):
                flag = stages.get(name)
                line += f" {name}={'yes' if flag is True else 'no' if flag is False else 'unknown'}"
        earlier = checks.get("openIncident")
        if earlier and earlier.get("runId") != checks.get("runId"):
            line += f" · unresolved receipt {session(earlier['scheduledDate'])} {code(earlier['status'])} / {code(earlier.get('cause') or 'UNSPECIFIED')}"
        issues = [code(i) for i in checks.get("deliveryIssues", []) if i != cause]
        if issues:
            line += " · delivery " + ", ".join(issues)
        if key == "capital-flows":
            for item in checks.get("vehicles", []):
                if item["id"] not in {"sp500","gold","btc","eth","ewj"}:
                    raise ValueError("Unknown vehicle")
                line += f" · {item['id']} {session(item.get('effectiveDate'))} {code(item['status'])}"
                if item.get("error"):
                    line += "/" + code(item["error"])
        lines.append(line)
    return seen, lines


def spot_summary(spot):
    if not spot:
        return "VIX spot · UNVERIFIED"
    gap = spot.get("gap")
    if gap is not None and (type(gap) is not int or not 0 <= gap <= 2000):
        raise ValueError("Invalid session gap")
    return (f"VIX spot · {code(spot['status'])} · ES {session(spot['es'])} · EN {session(spot['en'])}"
            f" · market close {session(spot['marketClose'])} · session gap {gap if gap is not None else 'unknown'}")


def execute():
    now = dt.datetime.now(dt.timezone.utc)
    run_id, run_number = int(os.environ["GITHUB_RUN_ID"]), int(os.environ["GITHUB_RUN_NUMBER"])
    branch = os.environ["MONITOR_DEFAULT_BRANCH"]
    if not re.fullmatch(r"[A-Za-z0-9._/-]{1,100}", branch):
        raise ValueError("Unexpected branch")
    old, broken = previous(run_number, branch)
    rows, observation = [], {}
    try:
        rows = fetch_report(os.environ.get("OPERATIONS_READ_SECRET", ""), observation)
    except (ValueError, KeyError, TypeError, OSError):
        own = incident_row("supervisor", "PRODUCTION_REPORT_UNAVAILABLE")
    else:
        missed = old and (now - iso(old["checkedAt"]) > DAY + dt.timedelta(hours=6))
        if broken or missed:
            own = incident_row("supervisor", "PREVIOUS_SCAN_UNVERIFIED" if broken else "PREVIOUS_SCAN_MISSED")
        else:
            own = {"process":"supervisor", "status":"UNCHANGED", "cause":None, "expected":None, "visible":None,
                   "impact":"The independent daily check completed.", "intervention":False}
    rows.append(own)
    state, events = transitions(old["incidents"] if old else {}, rows)
    # No provider body, URL, credentials or private account data enter this artifact.
    since, lines = open_summary(old, state, rows, now.date())
    record = {"version":1,"runId":run_id,"checkedAt":now.isoformat(),"incidents":state,"since":since}
    root = Path(os.environ["RUNNER_TEMP"]) / "web03-monitor"
    root.mkdir(exist_ok=True)
    (root / "state.json").write_text(json.dumps(record, sort_keys=True))
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        print("### Operational supervision\n", file=out)
        print(f"Checked {len(rows)} processes including the supervisor. Open incidents: {len(state)}.", file=out)
        if lines:
            print("\n#### ⚠ Open incidents · elapsed calendar days in UTC\n", file=out)
            changed = {row["process"] for _, row in events}
            for key, line in zip(sorted(state), lines):
                print("- " + line, file=out)
                print(line if key in changed else "::warning::" + line)
        print("\n#### Public observation only · FRED release time unverified\n", file=out)
        spot = observation.get("spot")
        spot_line = spot_summary(spot)
        print(spot_line, file=out)
        print(("::notice::" if spot and spot["status"] == "ALIGNED" else "::warning::") + spot_line)
        if events:
            print("\n#### Transitions\n", file=out)
        for action, row in events:
            for field in ("expected","visible"):
                if row.get(field) and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row[field]):
                    raise ValueError("Invalid session")
            if not re.fullmatch(r"[A-Za-z0-9 ,.'-]{1,170}", row.get("impact") or ""):
                raise ValueError("Invalid impact")
            text = (f"{row['process']} · {action} · {row['status']} · {row.get('cause') or 'HEALTHY'} · "
                    f"expected {row.get('expected') or 'unknown'}, last visible {row.get('visible') or 'unknown'}. "
                    f"{row['impact']} Read-only check completed. Human intervention: {bool(row.get('intervention'))}.")
            print("- " + text, file=out)
            print(("::notice::" if action == "recovered" else "::warning::") + text)
    return int(any(action != "recovered" for action, _ in events))


if __name__ == "__main__":
    try:
        sys.exit(execute())
    except (OSError, ValueError, TypeError, KeyError, IndexError, subprocess.SubprocessError, zipfile.BadZipFile):
        print("::error::VERIFICATION_FAILED: independent supervisor state could not be verified.", file=sys.stderr)
        sys.exit(2)
