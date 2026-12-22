"""Generate reproducible synthetic inputs and independent Decimal expectations (stdlib only)."""
import argparse
import csv
import io
import json
import random
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal as D, getcontext

getcontext().prec = 70
SEED = 20261201
CASES = 10_000
AS_OF = "2026-01-30"
CENT = D("0.01")


def day(i):
    return (date(2026, 1, 1) + timedelta(days=i)).isoformat()


def fixed(x):
    return format(x, "f")


def amount(rng, low, high, places=2):
    return D(rng.randint(low, high)).scaleb(-places)


def textdict(values):
    return {k: fixed(v) for k, v in values.items()}


def ledger_case(rng, n):
    """Post exact movement amounts to each currency/asset account as events are generated."""
    cash, units = defaultdict(D), defaultdict(D)
    records = []
    assets = [("ALFA", "USD"), ("BETA", "EUR"), ("GAMMA", "USD")]

    def post(kind, currency, asset="", qty=None, price=None, gross=None, commission=None):
        row = dict(kind=kind, currency=currency, date=day(len(records)))
        if qty is None:
            row["amount"] = fixed(gross)
            cash[currency] += gross if kind in ("deposit", "income", "interest", "rebate") else -gross
        else:
            sign = 1 if kind == "buy" else -1
            fee_ccy, fee = commission
            units[(asset, currency)] += sign * qty
            exact_gross = qty * price
            cash[currency] -= sign * exact_gross
            cash[fee_ccy] -= fee
            row.update(asset=asset, quantity=fixed(qty), price=fixed(price),
                       fee=fixed(fee), feeCurrency=fee_ccy)
            if fee and len(records) % 2:
                row.update(feeEffect="cash", fee=fixed(-fee))
            # Exercise each supported representation of a trade.
            representation = (n + len(records)) % 4
            if representation != 0:
                row["amount"] = fixed(exact_gross)
            if representation == 1:
                del row["quantity"]
            if representation == 2:
                del row["price"]
        records.append(row)

    for ccy in ("USD", "EUR"):
        post("deposit", ccy, gross=amount(rng, 1_000_000, 3_000_000))
    for j in range(12 + n % 5):
        asset, ccy = assets[j % len(assets)]
        if j in (5, 10):
            post("deposit" if j == 5 else "withdraw", ccy, gross=amount(rng, 1, 8900))
            continue
        qty = amount(rng, 1, 280)
        side = "sell" if units[asset, ccy] >= qty and j % 3 != 1 else "buy"
        price = amount(rng, 100, 54_990)
        # Net rebates, ordinary commissions, explicit zero and separate fee currencies.
        fee = [amount(rng, 1, 150), -amount(rng, 1, 150), D(0)][(j+n) % 3]
        fee_ccy = ("EUR" if ccy == "USD" else "USD") if j % 4 == 2 else ccy
        post(side, ccy, asset, qty, price, commission=(fee_ccy, fee))
    for subtype, ccy in [("tax", "USD"), ("interest", "EUR"), ("fee", "EUR"), ("income", "USD")]:
        post(subtype, ccy, gross=amount(rng, 1, 150))
    if n % 2:
        rng.shuffle(records)
    assert min(cash.values()) > 0
    held = {f"{a}:{c}": v for (a, c), v in units.items() if v}
    fx = amount(rng, 6000, 17000, 4)
    quotes, market = {}, {}
    for (a, c), v in units.items():
        if v:
            quote = amount(rng, 25, 69000)
            quotes[a] = fixed(quote)
            market[a] = v * quote * (fx if c == "EUR" else 1)
    for c, v in cash.items():
        market["CASH."+c] = v * (fx if c == "EUR" else 1)
    total = sum(market.values(), D(0))
    return dict(type="ledger", id=n, rows=records, quotes=quotes, fx={"EUR": fixed(fx)},
                expected=dict(cash=textdict(cash), units=textdict(held), total=fixed(total),
                              weights=textdict({a: v/total for a, v in market.items()})))


def twr_case(rng, n):
    mode = n % 10
    start = amount(rng, 80_000, 700_000)
    flows, marks = [start], []
    opening = start
    factors = []
    for j in range(2 + n % 4):
        before = (opening * amount(rng, 6300, 14900, 4)).quantize(CENT)
        flow = amount(rng, 1200, 4300)
        if j % 2:
            flow = -min(before / 3, flow).quantize(CENT)
        if j == 0 and mode == 4:
            before = D(0)  # loss, then fresh capital
        if j == 0 and mode == 5:
            flow = -before  # fully withdrawn, then a later new contribution
        if j == 1 and mode == 5:
            before, flow = D(0), amount(rng, 2300, 9200)
        factors.append(before / opening if opening > 0 else None)
        flows.append(flow)
        marks.append(before)
        opening = before + flow
    end = (opening * amount(rng, 6300, 14900, 4)).quantize(CENT)
    if mode == 1:
        end = D(0)  # complete end-period loss is a valid -100%
    if mode == 2:
        end = opening
    if mode in (3, 6):
        marks[-1] = None if mode == 3 else D(-1)
    if mode in (4, 5, 3, 6):
        answer = None
    else:
        chain = end / opening
        for f in factors:
            chain *= f
        answer = fixed(chain - 1)
    expected_segments = None
    if mode in (4, 5):
        # Independent capital spells. The withdrawal happens AFTER the first marked return.
        first = -D(1) if mode == 4 else factors[0] - 1
        restart = 1 if mode == 4 else 2
        second = end / opening
        for factor in factors[restart:]:
            second *= factor
        expected_segments = [dict(fraction=fixed(first), closing="TOTAL_LOSS" if mode == 4 else "FULL_WITHDRAWAL"),
                             dict(fraction=fixed(second - 1), closing="PERIOD_END")]
    net = sum(flows, D(0))
    return dict(type="twr", id=n, flows=[dict(date=day(i), amount=fixed(x)) for i, x in enumerate(flows)],
                before=[fixed(x) if x is not None else None for x in marks], ending=fixed(end),
                expected=dict(funding=fixed(net), gain=fixed(end-net), fraction=answer, segments=expected_segments),
                scenario=["linked","terminal_loss","flat_last","missing_mark","loss_refunded",
                          "full_withdrawal_refunded","negative_mark","linked","linked","linked"][mode])


def statement(n, case, rng):
    cash = amount(rng, 10, 145_000)
    mv = amount(rng, 160, 1_250_000)
    nav = cash + mv
    rows = [
        ["Statement","Header","Field Name","Field Value"],
        ["Statement","Data","Period","2026-01-01 - "+AS_OF],
        ["Account Information","Header","Field Name","Field Value"],
        ["Account Information","Data","Account","SYNTHETIC-DEMO"],
        ["Account Information","Data","Base Currency","USD"],
        ["Open Positions","Header","DataDiscriminator","Asset Category","Currency","Symbol","Conid","Quantity","Close Price","Value"],
        ["Open Positions","Data","Summary","Stocks","USD","ALFA","10001","1",fixed(mv),fixed(mv)],
        ["Cash Report","Header","Currency Summary","Currency","Total"],
        ["Cash Report","Data","Ending Cash","USD",fixed(cash)],
    ]
    if case == "incomplete_cash":
        rows.append(["Cash Report","Data","Ending Cash","EUR","missing"])
    if case == "unknown_discriminator":
        rows.append(["Open Positions","Data","Odd","Stocks","USD","BETA","10003","2","20","40"])
    if case == "duplicate_lot":
        rows.append(["Open Positions","Data","Lot","Stocks","USD","ALFA","10001","1",fixed(mv),fixed(mv)])
    if case == "homonyms":
        rows.append(["Open Positions","Data","Summary","Stocks","USD","ALFA","10002","1","42","42"])
        nav += 42
    diff = amount(rng, 1100, 30000) if case == "material_mismatch" else D(0)
    if case != "no_nav":
        rows.extend([["Net Asset Value","Header","Asset Class","Prior Total","Current Total"],
                     ["Net Asset Value","Data","Total","", fixed(nav + diff)]])
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerows(rows)
    return dict(type="broker", id=n, scenario=case, csv=buf.getvalue(),
                expected=dict(declared=fixed(nav + diff) if case != "no_nav" else None,
                              reconstructed=fixed(nav), difference=fixed(diff)))


def bad_ledger(rng, n):
    # All but one evidenced constraint hold in each input. Future cash must not repair history.
    funds = amount(rng, 5000, 1000000)
    unit = amount(rng, 1, 2000)
    gap = amount(rng, 1, 500)
    deposit = dict(kind="deposit", currency="USD", amount=fixed(funds), date=day(1))
    top_up = dict(deposit, amount=fixed(gap), date=day(3))
    buy = dict(kind="buy", asset="ALFA", currency="USD", date=day(2), quantity="1", price=fixed(funds), fee="0")
    variant = n % 6
    if variant == 0:
        buy["price"] = fixed(funds + gap)
        rows, reason = [deposit, buy, top_up], "financing"
    elif variant == 1:
        rows, reason = [deposit, buy, dict(buy, kind="sell", date=day(3), quantity=fixed(1+unit))], "short"
    elif variant == 2:
        rows, reason = [deposit, dict(buy, feeCurrency="JPY", fee=fixed(gap)), dict(top_up, currency="JPY")], "financing"
    elif variant == 3:
        rows, reason = [deposit, dict(buy, date="2026-02-20")], "date"
    elif variant == 4:
        rows, reason = [deposit, dict(buy, amount=fixed(funds/2))], "operation"
    else:
        rows, reason = [deposit, dict(top_up, kind="withdraw", amount=fixed(funds + gap)), dict(deposit, date=day(4))], "financing"
    return dict(type="rejected", id=n, rows=rows, scenario=reason)


def edges():
    for scenario in ("intermediate_financing","oversell","fee_currency_unfunded","future",
                     "fx_underflow","fx_overflow","normalization_underflow","sum_overflow",
                     "positive_extreme","unknown_fx","comma_mixed","comma_decimal"):
        yield dict(type="edge", id=scenario)


def corpus():
    rng = random.Random(SEED)
    for i in range(CASES):
        yield ledger_case(rng, i)
        yield twr_case(rng, i)
    variants = ["exact","duplicate_lot","no_nav","material_mismatch","incomplete_cash",
                "unknown_discriminator","homonyms"]
    for n in range(700):
        yield statement(n, variants[n % len(variants)], rng)
    for n in range(1200):
        yield bad_ledger(rng, n)
    yield from edges()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output")
    args = parser.parse_args()
    with open(args.output, "w", encoding="utf-8", newline="\n") as out:
        for record in corpus():
            out.write(json.dumps(record, separators=(",", ":"), ensure_ascii=True) + "\n")
