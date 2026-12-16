"""Reproduce the offline synthetic comparison in pfl-mixed-clock-proposal.md."""
import datetime as dt
import hashlib
import json
import math
from collections import Counter
from pathlib import Path
import statistics
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
EDITION_DIGEST = "7c03093730297ec4198fba7f707dd3a5b1fc87778ac58e96a821a7bddc81f171"
# Exchange calendar, fixed for the dates covered by this sample. See proposal.
EARLY = frozenset("""2024-07-03 2024-11-29 2024-12-24 2025-07-03
2025-11-28 2025-12-24 2026-11-27""".split())
NY = ZoneInfo("America/New_York")
UTC = dt.timezone.utc
HOUR = dt.timedelta(hours=1)
SEED = b"pfl-mixed-valuation/0.1.0-draft.synthetic.01"
WEIGHTS = (0.60, 0.25, 0.15)
YEAR_HOURS = 365.2425 * 24


def closes():
    package = (ROOT / "public/pfl/etfiq-tri-2026-11-30.json").read_bytes()
    if hashlib.sha256(package).hexdigest() != EDITION_DIGEST:
        raise ValueError("Unrecognised input edition")
    dates = json.loads(package)["dates"]
    if not EARLY.issubset(dates) or len(set(dates)) != 731:
        raise ValueError("Incomplete fixed session schedule")
    return [dt.datetime.combine(dt.date.fromisoformat(d), dt.time(13 if d in EARLY else 16), NY)
            .astimezone(UTC) for d in dates]


def paths(start, end):
    """Three deterministic hourly log levels; no vendor prices or personal data."""
    levels = (0., 0., 0.)
    values = {start: levels}
    instant = start
    while instant < end:
        instant += HOUR
        raw = hashlib.sha256(SEED + instant.isoformat().encode("ascii")).digest()
        shocks = [(int.from_bytes(raw[i:i + 8], "big") / 2**64 - 0.5) * math.sqrt(12)
                  for i in range(0, 32, 8)]
        common, equity, btc, eth = shocks
        # The latent equity factor is observed only at its synthetic closing marks.
        increments = (0.0011 * common + 0.0012 * equity,
                      0.0028 * common + 0.0065 * btc,
                      0.0030 * common + 0.0025 * btc + 0.0071 * eth)
        levels = tuple(a + b for a, b in zip(levels, increments))
        values[instant] = levels
    return values


def correlation(x, y):
    x_mean, y_mean = statistics.mean(x), statistics.mean(y)
    cross = math.fsum((a - x_mean) * (b - y_mean) for a, b in zip(x, y))
    return cross / ((len(x) - 1) * statistics.stdev(x) * statistics.stdev(y))


def compare(grid, tape, crypto_instants):
    marks = [(tape[etf][0], *tape[crypto][1:]) for etf, crypto in zip(grid, crypto_instants)]
    increments = [[math.expm1(new - old) for old, new in zip(start, end)]
                  for start, end in zip(marks, marks[1:])]
    # One hypothetical rebalance per exchange interval. Use log portfolio
    # returns for both clock diagnostics; the production web contract is separate.
    returns = [math.log1p(math.fsum(w * r for w, r in zip(WEIGHTS, item))) for item in increments]
    hours = [(b - a) / HOUR for a, b in zip(grid, grid[1:])]
    years = sum(hours) / YEAR_HOURS
    hourly_drift = math.fsum(returns) / sum(hours)
    residual_ss = math.fsum((r - hourly_drift * h) ** 2 for r, h in zip(returns, hours))
    return {
        "age_hours_range": [min((a - b) / HOUR for a, b in zip(grid, crypto_instants)),
                            max((a - b) / HOUR for a, b in zip(grid, crypto_instants))],
        "portfolio_log_sd_per_interval": round(statistics.stdev(returns), 9),
        "log_sd_times_sqrt252_diagnostic": round(statistics.stdev(returns) * math.sqrt(252), 9),
        "log_sd_times_sqrt365_diagnostic": round(statistics.stdev(returns) * math.sqrt(365), 9),
        "elapsed_year_residual_quadratic_variation": round(math.sqrt(residual_ss / years), 9),
        "simple_return_corr_equity_btc": round(correlation(
            [x[0] for x in increments], [x[1] for x in increments]), 9),
        "simple_return_corr_equity_eth": round(correlation(
            [x[0] for x in increments], [x[2] for x in increments]), 9),
    }


def study():
    grid = closes()
    midnight = [t.replace(hour=0, minute=0) for t in grid]
    next_midnight = [t + dt.timedelta(days=1) for t in midnight]
    tape = paths(midnight[0], next_midnight[-1])
    if not (len(grid) == 731 and all(previous < mark < future
                                     for previous, mark, future in zip(midnight, grid, next_midnight))):
        raise ValueError("Clock controls failed")
    hours = Counter(int((b - a) / HOUR) for a, b in zip(grid, grid[1:]))
    if sum(hours.values()) != 730 or max(hours) <= 72 or len(set(t.hour for t in grid)) < 3:
        raise ValueError("Session durations or clocks inconsistent")
    return {
        "proposal": "pfl-mixed-valuation/0.1.0-draft", "enabled": False,
        "nature": "SYNTHETIC_ALL_PRICES", "seed": SEED.decode(),
        "schedule_sha256": EDITION_DIGEST, "first_cut_utc": grid[0].isoformat(),
        "last_cut_utc": grid[-1].isoformat(), "valuations": len(grid),
        "returns": len(grid)-1, "early_closes": len(EARLY),
        "interval_hours_counts": dict(sorted(hours.items())),
        "synchronous_closes": compare(grid, tape, grid),
        "prior_midnight_crypto_stale_diagnostic": compare(grid, tape, midnight),
        "same_date_utc_candle_future_closes_rejected": sum(f > t for f, t in zip(next_midnight, grid)),
        "fixed_1600_ny_marks_after_early_close_rejected": sum(t.astimezone(NY).hour == 13 for t in grid),
        "exact_midnight_equity_marks_available": len(set(grid).intersection(midnight))
    }


if __name__ == "__main__":
    print(json.dumps(study(), indent=2))
