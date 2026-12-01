"""Generate independent synthetic broker statements and Decimal reference results (stdlib only)."""
import argparse
import csv
import hashlib
import io
import json
import random
from decimal import Decimal as D, getcontext
from pathlib import Path

getcontext().prec = 90
SEED = 2026120102
PLACES = {"USD": 2, "EUR": 2, "GBP": 2, "CHF": 2, "JPY": 0, "KRW": 0, "KWD": 3, "BHD": 3}
CURRENCIES = tuple(PLACES)
COUNT = 10_000


def fixed(value):
    return format(value, "f")


def quantum(places):
    return D(1).scaleb(-places)


def unit(currency):
    return quantum(PLACES[currency])


def draw(rng, currency):
    return D(rng.randint(10_000, 19_999_999)) * unit(currency)


def rounding(amount, currency):
    """Statement fields may have additional decimals, but whole numbers never buy a wide allowance."""
    return min(unit(currency), D(1).scaleb(amount.as_tuple().exponent)) / 2


def statement(base, positions, cash, rates, controls, nav):
    rows = [
        ["Statement", "Header", "Field Name", "Field Value"],
        ["Statement", "Data", "Title", "SYNTHETIC precision and class oracle"],
        ["Statement", "Data", "Period", "2026-01-02 - 2026-01-30"],
        ["Account Information", "Header", "Field Name", "Field Value"],
        ["Account Information", "Data", "Account", "SYNTHETIC-ORACLE"],
        ["Account Information", "Data", "Base Currency", base],
        ["Open Positions", "Header", "DataDiscriminator", "Asset Category", "Currency",
         "Symbol", "Quantity", "Close Price", "Value"],
    ]
    for symbol, category, currency, quantity, price, quoted in positions:
        rows.append(["Open Positions", "Data", "Summary", category, currency, symbol,
                     fixed(quantity), fixed(price), fixed(quoted) if quoted is not None else ""])
    rows.extend([["Cash Report", "Header", "Currency Summary", "Currency", "Total"],
                 ["Cash Report", "Data", "Ending Cash", base, fixed(cash)]])
    if rates:
        rows.append(["Base Currency Exchange Rate", "Header", "Currency", "Rate"])
        for ccy, rate in rates.items():
            rows.append(["Base Currency Exchange Rate", "Data", ccy, fixed(rate)])
    rows.append(["Net Asset Value", "Header", "Asset Class", "Prior Total", "Current Total"])
    control_rows = []
    for label, amount, compared, status in controls:
        rows.append(["Net Asset Value", "Data", label, "", fixed(amount)])
        control = dict(line=len(rows), label=label, declared=fixed(amount), status=status)
        if compared is not None:
            control.update(actual=fixed(compared), difference=fixed(amount - compared))
        control_rows.append(control)
    rows.append(["Net Asset Value", "Data", "Total", "", fixed(nav)])
    stream = io.StringIO(newline="")
    csv.writer(stream, lineterminator="\n").writerows(rows)
    return stream.getvalue(), control_rows


CLASS_MODES = ("offset-empty", "matched", "offset", "cash-offset", "exact-repeat",
               "opposed-repeat", "unknown", "total-only", "umbrella", "hierarchy",
               "ambiguous-overlap", "single-broker-class", "missing-fx", "fx-offset", "material-nav",
               "subtotal-on", "subtotal-within", "subtotal-out")


def class_case(i, rng):
    mode = CLASS_MODES[i % len(CLASS_MODES)]
    base = CURRENCIES[(i // len(CLASS_MODES)) % len(CURRENCIES)]
    foreign = CURRENCIES[(CURRENCIES.index(base) + 1 + i % 7) % 8]
    if mode.startswith("subtotal-"):
        # Choose an exact decimal FX so foreign detail crosses the inclusive subtotal limit.
        # 2*N - u = 25*u makes the quotient terminate without rounding in Decimal.
        native_unit = unit(foreign)
        native = 13 * native_unit
        declared = draw(rng, base)
        center_rate = (2 * declared + unit(base)) / (2 * native-native_unit)
        perturb = unit(base) / (native * 100_000)
        # A finite decimal increment preserves exact authored source precision.
        step = D(1).scaleb(perturb.adjusted()-2)
        rate = center_rate + {"subtotal-on": D(0), "subtotal-within": -step, "subtotal-out": step}[mode]
        actual = native * rate
        cash = draw(rng, base)
        limit = (native_unit * rate + unit(base)) / 2
        ok = abs(actual - declared) <= limit
        assert ok == (mode != "subtotal-out")
        total = cash + actual
        source, controls = statement(base, [("SYN-STOCK", "Stocks", foreign, D(1), native, native)],
                                   cash, {foreign: rate}, [("Cash", cash, cash, "MATCH"),
                                   ("Stock", declared, actual, "MATCH" if ok else "DIFFERENCE")], total)
        return dict(id=f"class-{i:05d}", family="class", mode=mode, currency=base,
                    source=source, expected=dict(status="RECONCILED" if ok else "DIFFERENCE",
                    eligible=ok, controls=controls, declared=fixed(total), reconstructed=fixed(total), difference="0"))
    cash = draw(rng, base)
    local_stock = draw(rng, base)
    foreign_fund = draw(rng, foreign)
    rate = D(rng.randrange(73, 344)) / 100
    positions = [("SYN-STOCK", "Stocks", base, D(1), local_stock, local_stock)]
    converted = foreign_fund * rate
    if mode in ("offset-empty", "single-broker-class"):
        converted = D(0)
    else:
        positions.append(("SYN-FUND", "ETF", foreign, D(1), foreign_fund, foreign_fund))
    rates = {foreign: rate} if converted and mode != "missing-fx" else {}
    if i == 0:
        local_stock, cash = D(1000), D(100)
        positions = [("SYN-STOCK", "Stocks", base, D(10), D(100), local_stock)]
    gap = D(100) if i == 0 else min(local_stock / 3, max(D("2"), local_stock / 13)).quantize(unit(base))
    stock = local_stock
    fund = converted
    declared_cash = cash
    expected_status = "RECONCILED"
    if mode in ("offset", "offset-empty", "fx-offset"):
        stock -= gap
        fund += gap
        expected_status = "DIFFERENCE"
    if mode == "cash-offset":
        stock -= gap
        declared_cash += gap
        expected_status = "DIFFERENCE"
    records = []
    def add(label, stated, reconstructed):
        state = "MATCH" if stated == reconstructed else "DIFFERENCE"
        records.append((label, stated, reconstructed, state))

    add("Cash", declared_cash, cash)
    if mode not in ("umbrella",):
        add("Stock", stock, local_stock)
        if mode != "single-broker-class":
            add("ETF", fund, converted)
    if mode in ("umbrella", "hierarchy"):
        add("Stocks and ETFs", local_stock + converted, local_stock + converted)
    if mode == "umbrella":
        # A combined total cannot distinguish two assignments with identical capital but
        # different stock / ETF exposure. The individual rows remain unaudited by class.
        expected_status = "INSUFFICIENT"
    if mode == "exact-repeat":
        records.append(("Stock", stock, None, "DUPLICATE"))
    if mode == "opposed-repeat":
        records = [(label, v, None if label == "Stock" else a, None if label == "Stock" else s)
                   for label, v, a, s in records]
        records.append(("Stock", stock + gap, None, "AMBIGUOUS"))
        expected_status = "INSUFFICIENT"
    if mode == "unknown":
        records.append(("Opaque Risk Sleeve", D(0), None, "UNSUPPORTED"))
        expected_status = "INSUFFICIENT"
    if mode == "total-only":
        records = []
        expected_status = "INSUFFICIENT"
    if mode == "ambiguous-overlap":
        records.append(("Equities", local_stock + converted, None, "AMBIGUOUS"))
        expected_status = "INSUFFICIENT"
    if mode == "missing-fx":
        records = [(l, v, a if l != "ETF" else None, s if l != "ETF" else "INSUFFICIENT")
                   for l, v, a, s in records]
        expected_status = "INSUFFICIENT"
    total = cash + local_stock + converted
    nav = total + (gap if mode == "material-nav" else D(0))
    if mode == "material-nav":
        expected_status = "DIFFERENCE"
    source, controls = statement(base, positions, cash, rates, records, nav)
    expected = dict(status=expected_status, eligible=expected_status == "RECONCILED",
                    controls=controls, declared=fixed(nav))
    if mode != "missing-fx":
        expected.update(reconstructed=fixed(total), difference=fixed(nav-total))
    return dict(id=f"class-{i:05d}", family="class", mode=mode, currency=base,
                source=source, expected=expected)


MONEY_MODES = ("exact", "lower-on", "upper-on", "lower-within", "upper-within", "lower-out",
               "upper-out", "fractional", "large-quantity", "fine-inside", "fine-outside",
               "tiny-price", "converted", "converted-out", "material", "calculated-only",
               "conversion-underflow", "conversion-overflow", "negative-fx", "missing-fx")


def money_case(i, rng):
    native = CURRENCIES[i % 8]
    mode = MONEY_MODES[(i // 8) % len(MONEY_MODES)]
    other = CURRENCIES[(CURRENCIES.index(native) + 1 + (i // 160) % 7) % 8]
    converted = mode.startswith(("converted", "conversion")) or mode in ("missing-fx", "negative-fx")
    report = other if converted else native
    places = PLACES[native] + (3 if mode.startswith("fine-") else 0)
    value = draw(rng, native).quantize(quantum(places))
    band = rounding(value, native)
    step = band / 100_000
    q = D(1)
    delta = {"lower-on": -band, "upper-on": band, "lower-within": -band+step,
             "upper-within": band-step, "lower-out": -band-step, "upper-out": band+step,
             "fine-inside": band-step, "fine-outside": band+step, "fractional": band,
             "large-quantity": -band, "converted": band, "converted-out": -band-step,
             "material": band*10}.get(mode, D(0))
    if mode == "fractional":
        q = rng.choice([D("0.125"), D("1.25"), D("2.5"), D("0.0625")])
    if mode in ("large-quantity", "tiny-price"):
        q = D(10) ** rng.randint(8, 12)
    price = (value + delta) / q
    rate = D(rng.randint(37, 2725)).scaleb(-3) if converted else D(1)
    if i == 4:  # Audited JPY example remains the same everywhere this corpus runs.
        value, q, price = D("301"), D("3"), D("100.20")
    if mode == "conversion-underflow":
        q, price, value, rate = D(1), D("1e-200"), D("1e-200"), D("1e-200")
    elif mode == "conversion-overflow":
        q, price, value, rate = D(1), D("1e200"), D("1e200"), D("1e200")
    elif mode == "negative-fx":
        rate = -rate
    local_mark = q * price if mode == "calculated-only" else value
    fx_ok = rate > 0 and mode not in ("missing-fx", "conversion-underflow", "conversion-overflow")
    is_valid = fx_ok and (mode == "calculated-only" or abs(q*price-value) <= rounding(value, native))
    total = local_mark * rate
    # Deliberately invalid FX is paired with otherwise ordinary statement totals rather than
    # asking the provider parser to handle a second, independent overflow in the stated NAV.
    nav = total if fx_ok else D(100)
    cash = D(0).quantize(unit(report))
    source, _ = statement(report,
        [("SYN-MARK", "Stocks", native, q, price, None if mode == "calculated-only" else value)],
        cash, {native: rate} if converted and mode != "missing-fx" else {},
        [("Cash", cash, None, None), ("Stock", nav, None, None)], nav)
    expected = dict(eligible=is_valid, ledgerAccepted=is_valid, stockIncluded=is_valid)
    if is_valid:
        expected.update(reconstructed=fixed(total), ledgerTotal=fixed(total), difference="0",
                        ledgerNative=fixed(local_mark))
    return dict(id=f"money-{i:05d}", family="money", mode=mode, currency=native,
                source=source, expected=expected)


def aggregate_witness(index):
    allocations = ((D(900), D(100)), (D(100), D(900)))
    stock, fund = allocations[index]
    total = stock + fund
    cash = D(100)
    source, controls = statement("USD", [("SYN-STOCK", "Stocks", "USD", D(1), stock, stock),
        ("SYN-FUND", "ETF", "USD", D(1), fund, fund)], cash, {},
        [("Cash", cash, cash, "MATCH"), ("Stocks and ETFs", total, total, "MATCH")], total + cash)
    return dict(id=f"paired-{index:05d}", family="paired", mode="hidden-offsetting-allocation", currency="USD",
                source=source, expected=dict(status="INSUFFICIENT", eligible=False, controls=controls,
                declared=fixed(total+cash), reconstructed=fixed(total+cash), difference="0"))


def line(item):
    return json.dumps(item, separators=(",", ":"), ensure_ascii=True).encode("ascii") + b"\n"


def generate(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, generator, seed in (("class", class_case, SEED), ("money", money_case, SEED+1)):
        rng = random.Random(seed)
        path = directory / (name + ".jsonl")
        with path.open("wb") as target:
            for i in range(COUNT):
                target.write(line(generator(i, rng)))
        print(name, COUNT, seed, hashlib.sha256(path.read_bytes()).hexdigest())
    # Preserve the first frozen class oracle for comparison and public review of this correction.
    # Input bytes and all numeric reference fields are unchanged. Only the global eligibility
    # and status for combined-only controls become stricter in v2.
    with (directory / "class.jsonl").open(encoding="ascii") as source, (directory / "class-v1.jsonl").open("wb") as old:
        for record in source:
            item = json.loads(record)
            if item["mode"] == "umbrella":
                item["expected"].update(status="RECONCILED", eligible=True)
            old.write(line(item))
    (directory / "paired.jsonl").write_bytes(b"".join(line(aggregate_witness(i)) for i in range(2)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    generate(parser.parse_args().directory)
