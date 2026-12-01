"""Reproducible, synthetic-only oracle for levels and simple returns after FX translation."""
import argparse
import hashlib
import itertools
import json
import random
import subprocess
from decimal import Decimal as D, localcontext
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEED = 20261201
MONEY = ["USD", "EUR", "GBP", "CHF", "JPY"]
TOLERANCE = D("4e-15")
ADAPTER = """
import {readFileSync} from "node:fs";
import {importSeriesColumns} from "./lib/portfolio-fragility/history-series.ts";
import {simpleReturns} from "./lib/portfolio-fragility/engine.ts";
const results=JSON.parse(readFileSync(0,"utf8")).map(([quote,report,field,levels,rates])=>{
  const dates=["2026-01-05","2026-01-06","2026-01-07","2026-01-08"];
  const entry={asset:"AUDIT",quoteCurrency:quote,currency:quote,reportingCurrency:report,
    source:"SYNTHETIC corpus",providerId:"PFL/AUDIT",reference:"SYNTHETIC documented gross market TRI",
    isin:"",exchange:"",conid:"",acquired:"2026-01-09",dateOrder:"ISO",decimal:"dot",calendar:"WEEKDAYS",
    closures:"",synthetic:true,confirmed:true,fx:{mode:"rates",source:"SYNTHETIC rates",methodology:"Synchronous marks",
      acquired:"2026-01-09",confirmed:true,rates:new TextEncoder().encode(["Date,Valuation UTC,FX UTC,"+field,
        ...dates.map((d,i)=>[d,d+"T16:30:00Z",d+"T16:30:00Z",rates[i]].join(","))].join("\\n")).buffer}};
  const {rows,identity}=importSeriesColumns(["Date,Total Return Index",...dates.map((d,i)=>d+","+levels[i])].join("\\n"),entry);
  const converted=rows.map(r=>r.value);
  const computed=simpleReturns(dates,converted.map(n=>[n]));
  if(computed.status!=="OK") throw Error("missing returns");
  return [identity.fx.direction,converted,computed.returns.flat()];
});
process.stdout.write(JSON.stringify(results));
"""

def run():
    rng = random.Random(SEED)
    corpus = []
    for quote, report in itertools.permutations(MONEY, 2):
        for direct in (True, False):
            field = f"{report}_per_{quote}" if direct else f"{quote}_per_{report}"
            for _ in range(50):
                # Levels and rates change independently, including appreciation, depreciation and flat legs.
                level = D(rng.randint(10, 10**8)).scaleb(rng.randint(-6, 3))
                rate = D(rng.randint(10, 10**7)).scaleb(rng.randint(-9, 0))
                levels, rates = [level], [rate]
                for _ in range(3):
                    levels.append(levels[-1] * (1 + D(rng.randint(-910, 870)) / 4096))
                    rates.append(rates[-1] * (1 + D(rng.randint(-630, 610)) / 4096))
                corpus.append((quote, report, field, list(map(str,levels)), list(map(str,rates))))
    raw = json.dumps(corpus, separators=(",",":")).encode()
    output = subprocess.run(["node","--disable-warning=MODULE_TYPELESS_PACKAGE_JSON","--input-type=module","-e",ADAPTER],
                            input=raw, capture_output=True, cwd=ROOT, check=True)
    observed = json.loads(output.stdout, parse_float=D, parse_int=D)
    assert len(observed) == len(corpus) == 2000
    peak_abs = [D(0),D(0)]
    peak_norm = [D(0),D(0)]
    errors = 0
    level_at_peak = D(0)
    for (quote, report, field, levels, rates), (direction, actual_levels, actual_returns) in zip(corpus, observed):
        direct = field == f"{report}_per_{quote}"
        assert direction == ("MULTIPLY" if direct else "DIVIDE")
        assert len(actual_levels)==4 and len(actual_returns)==3
        expected_levels = [(D(l) * D(r) if direct else D(l) / D(r)) for l,r in zip(levels,rates)]
        # Independent factor composition on the native and FX legs.
        expected_returns = []
        for j in range(1,len(levels)):
            native_factor = D(levels[j]) / D(levels[j-1])
            currency_factor = D(rates[j]) / D(rates[j-1])
            expected_returns.append(native_factor * (currency_factor if direct else 1 / currency_factor) - 1)
        for k, (expected, actual) in enumerate(((expected_levels, actual_levels),(expected_returns, actual_returns))):
            for e, a in zip(expected, actual):
                absolute = abs(a-e)
                normalized = absolute/(abs(e) if k==0 else max(D(1),abs(e)))
                if k==0 and absolute>peak_abs[0]:
                    level_at_peak=e
                peak_abs[k] = max(peak_abs[k],absolute)
                peak_norm[k] = max(peak_norm[k],normalized)
                errors += normalized > TOLERANCE
    return {"seed":SEED,"nature":"SYNTHETIC","cases":len(corpus),"orderedPairs":20,"directions":2,
            "levels":len(corpus)*4,"returns":len(corpus)*3,"corpusSha256":hashlib.sha256(raw).hexdigest(),
            "oracle":"Python Decimal (80 digits)","levelRelativeTolerance":str(TOLERANCE),
            "returnAbsoluteToleranceForMagnitudeBelowOne":str(TOLERANCE),
            "maxLevelAbsoluteError":str(peak_abs[0]),"expectedLevelAtMaxAbsoluteError":str(level_at_peak),"maxLevelRelativeError":str(peak_norm[0]),
            "maxReturnAbsoluteError":str(peak_abs[1]),"divergences":errors}

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path)
    args=parser.parse_args()
    with localcontext() as ctx:
        ctx.prec=80
        result=run()
    report=json.dumps(result,indent=2)+"\n"
    if args.out:
        args.out.write_text(report,encoding="utf-8")
    print(report,end="")
    raise SystemExit(bool(result["divergences"]))
