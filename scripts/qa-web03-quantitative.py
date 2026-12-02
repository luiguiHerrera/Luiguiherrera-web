"""Reproduce the two sector volatility models from identical synthetic raw closes.

Run from the candidate checkout. --baseline points to the immutable previous
checkout, with the same installed Node dependencies. No provider requests.
"""
import argparse
import datetime as dt
import hashlib
import json
from decimal import Decimal as D, getcontext
from pathlib import Path
import random
import subprocess

getcontext().prec = 50
SYMBOLS = "XLK XLF XLV XLE XLY XLP XLI XLB XLU XLRE XLC".split()
CUTOFF = dt.date(2026, 12, 1)
SEED = 12022026
TOLERANCE = D("1e-10")  # Percentage points, unrounded annualized forecasts.


def make_fixture(count, kind, randomizer):
    dates = []
    day = CUTOFF
    # The longest case starts in July 2026 after Independence Day.
    holidays = {dt.date(2026, 9, 7), dt.date(2026, 11, 26)}
    while len(dates) < count:
        if day.weekday() < 5 and day not in holidays:
            dates.append(day.isoformat())
        day -= dt.timedelta(days=1)
    dates.reverse()
    values = {}
    for index, symbol in enumerate(SYMBOLS):
        level = 1_000_000 + 23_101 * index
        prices = []
        for tick in range(count):
            if kind == "variable":
                level += randomizer.randint(-14_000, 14_000)
            elif kind == "shock" and tick == count - 2:
                level += 95_000 - 1_123 * index
            prices.append(format(D(level) / D(10_000), ".4f"))
        values[symbol] = prices
    return {"id": f"{kind}-{count}", "dates": dates, "prices": values}


def oracle(case):
    series = [[D(x) for x in prices] for prices in case["prices"].values()]
    returns = [sum(prices[i] / prices[i-1] - 1 for prices in series) / len(series)
               for i in range(1, len(case["dates"]))]

    def sample_variance(values):
        avg = sum(values) / len(values)
        return sum((x - avg) ** 2 for x in values) / (len(values)-1)

    ewma = sample_variance(returns[:21])
    for change in returns[21:]:
        ewma = D(".94") * ewma + D(".06") * change ** 2
    unconditional = sample_variance(returns)
    garch = unconditional
    for change in returns:
        garch = D(".04") * unconditional + D(".06") * change ** 2 + D(".90") * garch
    return [(v*252).sqrt()*100 for v in (ewma, garch)]


# The adapter receives the provider's raw quote field and an intentionally
# different adjusted quote. A substitution changes the measured outputs.
RUNNER = """
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSectorEtfsData } from './lib/dashboard/adapters/sector-etfs.ts';
globalThis.fetch = () => { throw Error('Unauthorised network call'); };
const results = [];
for (const input of JSON.parse(readFileSync(0,'utf8'))) {
  const calls = [];
  const data = await loadSectorEtfsData({
    apiKey:'synthetic-fixture', now:Date.parse('2026-12-01T23:15:00Z'),
    sleep:async()=>{},
    fetcher:async url=>{
      assert.equal(url.searchParams.get('function'),'TIME_SERIES_DAILY');
      assert.equal(url.searchParams.get('outputsize'),'compact');
      const symbol = url.searchParams.get('symbol');
      assert.ok(input.prices[symbol] && !calls.includes(symbol));
      calls.push(symbol);
      const rows = Object.fromEntries(input.dates.map((date,i)=>[date,{
        '4. close':input.prices[symbol][i], '5. adjusted close':'1'
      }]).reverse());
      return Response.json({'Meta Data':{'2. Symbol':symbol},'Time Series (Daily)':rows});
    }
  });
  assert.equal(calls.length, 11);
  assert.equal(data.quantRisk.modelStatus, 'estimated');
  const metrics = [data.quantRisk.ewmaVolAnnualized, data.quantRisk.garchVolForecast];
  assert.ok(metrics.every(Number.isFinite));
  results.push({id:input.id, metrics});
}
console.log(JSON.stringify(results));
"""


def native(root, cases_bytes):
    command = ["node", "--import", "./scripts/trends-test-register.mjs",
               "--experimental-strip-types", "--input-type=module", "-e", RUNNER]
    return json.loads(subprocess.run(command, cwd=root, input=cases_bytes,
                                     stdout=subprocess.PIPE, check=True).stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, default=Path.cwd())
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    rng = random.Random(SEED)
    corpus = [make_fixture(count, kind, rng) for count in (64, 81, 100)
              for kind in ("constant", "variable", "shock")]
    data = json.dumps(corpus, separators=(",", ":"), sort_keys=True).encode()
    before = native(args.baseline.resolve(), data)
    after = native(args.candidate.resolve(), data)
    if before != after:
        raise ValueError("Identical model inputs produced different outputs in the two revisions.")
    rows = []
    maximum = D(0)
    assert len(corpus) == len(after)
    for case, got in zip(corpus, after):
        expected = oracle(case)
        assert got["id"] == case["id"]
        errors = [abs(D(str(actual)) - target) for actual, target in zip(got["metrics"], expected)]
        maximum = max(maximum, *errors)
        rows.append({"id": got["id"], "actualPercent": got["metrics"],
                     "expectedPercent": list(map(str, expected)), "absoluteErrors": list(map(str, errors))})
    assert maximum <= TOLERANCE, f"Forecast error exceeds {TOLERANCE}: {maximum}"
    report = {"fixtureNature": "SYNTHETIC", "seed": SEED, "session": str(CUTOFF),
              "symbols": SYMBOLS, "corpusSHA256": hashlib.sha256(data).hexdigest(),
              "oracle": "Python Decimal, 50-digit precision", "unit": "annualized percentage points",
              "tolerance": str(TOLERANCE), "maxAbsoluteError": str(maximum), "identicalAcrossTrees": before == after,
              "realProviderRequests": 0, "cases": rows}
    output = json.dumps(report, indent=2) + "\n"
    if args.out:
        args.out.write_text(output)
    else:
        print(output, end="")


if __name__ == "__main__":
    main()
