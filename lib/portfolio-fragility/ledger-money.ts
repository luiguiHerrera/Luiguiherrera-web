// Use exact decimal addition for cash and quantities. A negative intra-day balance
// must not disappear behind an epsilon, or arise from adding decimal cents in binary.
export type Decimal = { coefficient: bigint; exponent: number };
export const zero: Decimal = { coefficient: BigInt(0), exponent: 0 };
const ten = BigInt(10);
const syntax = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

export function readDecimal(text: string): Decimal | null {
  const clean = text.trim();
  if (!clean || clean.length > 1024) return null;
  const match = syntax.exec(clean);
  if (!match || !(match[2] || match[3])) return null;
  const numeric = Number(clean);
  const digits = match[2] + (match[3] ?? '');
  if (!Number.isFinite(numeric) || (numeric === 0 && /[1-9]/.test(digits))) return null;
  if (numeric === 0) return zero;
  return {
    coefficient: BigInt((match[1] === '-' ? '-' : '') + digits),
    exponent: Number(match[4] ?? 0) - (match[3]?.length ?? 0),
  };
}
export function asNumber(a: Decimal) {
  return Number(String(a.coefficient) + 'e' + a.exponent);
}
export function positive(a: Decimal | null): a is Decimal {
  return a !== null && a.coefficient > zero.coefficient;
}
export function negate(a: Decimal): Decimal {
  return { coefficient: -a.coefficient, exponent: a.exponent };
}
export function add(a: Decimal, b: Decimal): Decimal {
  if (!a.coefficient) return b;
  if (!b.coefficient) return a;
  const e = Math.min(a.exponent, b.exponent);
  return {
    coefficient:
      a.coefficient * ten ** BigInt(a.exponent - e) + b.coefficient * ten ** BigInt(b.exponent - e),
    exponent: e,
  };
}
export function multiply(a: Decimal, b: Decimal): Decimal {
  return { coefficient: a.coefficient * b.coefficient, exponent: a.exponent + b.exponent };
}
export function representable(a: Decimal): boolean {
  const n = asNumber(a);
  return Number.isFinite(n) && (n !== 0 || !a.coefficient);
}

// An inferred share quantity enters the holdings ledger. Only an exact finite
// decimal may be booked without a broker's declared quantity or rounding rule.
export function exactQuotient(a: Decimal, b: Decimal): Decimal | null {
  if (!positive(a) || !positive(b)) return null;
  let numerator = a.coefficient,
    denominator = b.coefficient;
  let left = numerator,
    right = denominator;
  while (right !== BigInt(0)) [left, right] = [right, left % right];
  numerator /= left;
  denominator /= left;
  const two = BigInt(2),
    five = BigInt(5);
  let twos = 0,
    fives = 0;
  while (denominator % two === BigInt(0)) {
    denominator /= two;
    twos++;
  }
  while (denominator % five === BigInt(0)) {
    denominator /= five;
    fives++;
  }
  if (denominator !== BigInt(1)) return null;
  const scale = Math.max(twos, fives);
  const quotient = {
    coefficient: numerator * two ** BigInt(scale - twos) * five ** BigInt(scale - fives),
    exponent: a.exponent - b.exponent - scale,
  };
  return representable(quotient) ? quotient : null;
}

// A budget bounds printed-value rounding for an accounting comparison. The amount
// and the decision stay decimal. Neither floating-point scale nor quote uncertainty
// is added to the acceptance boundary of a declared market value.
export type MoneyTerm = { amount: Decimal; budget: Decimal };
const half: Decimal = { coefficient: BigInt(5), exponent: -1 };
const representationLimit = BigInt(2) ** BigInt(50); // 1 / (4 * Number.EPSILON)
// SIX ISO 4217 List One, publication 2026-09-17. This operational snapshot
// excludes non-monetary codes with N.A. minor units and unknown currencies.
const currencyPrecision: readonly [number, string][] = [
  [0, 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF'],
  [
    2,
    'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD ' +
      'BTN BWP BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP ' +
      'DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF ' +
      'IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL ' +
      'MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR ' +
      'NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP ' +
      'SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD ' +
      'USN UYU UZS VED VES WST XAD XCD XCG YER ZAR ZMW ZWG',
  ],
  [3, 'BHD IQD JOD KWD LYD OMR TND'],
  [4, 'CLF UYW'],
];
const minorUnits = new Map<string, Decimal>();
for (const [digits, currencies] of currencyPrecision) {
  for (const currency of currencies.split(' ')) {
    minorUnits.set(currency, { coefficient: BigInt(1), exponent: -digits });
  }
}
function magnitude(a: Decimal) {
  return a.coefficient < BigInt(0) ? negate(a) : a;
}
export function compareDecimals(a: Decimal, b: Decimal): number {
  const delta = add(a, negate(b)).coefficient;
  return delta < BigInt(0) ? -1 : delta > BigInt(0) ? 1 : 0;
}
function smaller(a: Decimal, b: Decimal): Decimal {
  return compareDecimals(a, b) <= 0 ? a : b;
}
export function sameDecimalText(a: string, b: string): boolean {
  const left = readDecimal(a),
    right = readDecimal(b);
  return left && right ? compareDecimals(left, right) === 0 : a.trim() === b.trim();
}

/** Input has already passed the source's separator rules; retain trailing decimal places. */
export function moneyTerm(text: string, currency: string): MoneyTerm | null {
  const amount = readDecimal(text);
  const unit = minorUnits.get(currency);
  if (!amount || !unit) return null;
  const match = syntax.exec(text.trim())!;
  const exponent = Number(match[4] ?? 0) - (match[3]?.length ?? 0);
  // Bound powers even for an otherwise valid zero with an unbounded exponent.
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 2048) return null;
  const quantum = { coefficient: BigInt(1), exponent: Math.min(unit.exponent, exponent) };
  return { amount, budget: multiply(quantum, half) };
}
/** Activity Statement administrative amounts use a dot and validated comma groups. */
export function sourceMoneyTerm(raw: string, currency: string): MoneyTerm | null {
  const text = raw.trim();
  if (text.includes(',') && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) return null;
  return moneyTerm(text.replaceAll(',', ''), currency);
}
export function sumMoney(terms: readonly MoneyTerm[]): MoneyTerm {
  let amount = zero,
    budget = zero;
  for (const term of terms) {
    amount = add(amount, term.amount);
    budget = add(budget, term.budget);
  }
  return { amount, budget };
}
export function convertMoney(term: MoneyTerm, rate: Decimal): MoneyTerm {
  return { amount: multiply(term.amount, rate), budget: multiply(term.budget, rate) };
}
export function moneyRepresentable(amount: Decimal, currency: string): boolean {
  const unit = minorUnits.get(currency);
  if (!representable(amount) || !unit) return false;
  const limit = multiply(unit, { coefficient: representationLimit, exponent: 0 });
  return compareDecimals(magnitude(amount), limit) <= 0;
}
export function compareMoney(actual: MoneyTerm, declared: MoneyTerm, currency: string) {
  const residual = add(declared.amount, negate(actual.amount));
  const budget = add(actual.budget, declared.budget);
  const available =
    moneyRepresentable(actual.amount, currency) &&
    moneyRepresentable(declared.amount, currency) &&
    representable(residual) &&
    representable(budget);
  const difference = available ? asNumber(residual) : null;
  const ratio =
    difference !== null && declared.amount.coefficient !== BigInt(0)
      ? difference / Math.abs(asNumber(declared.amount))
      : null;
  return {
    available,
    match: available && compareDecimals(magnitude(residual), budget) <= 0,
    difference,
    relative:
      ratio !== null && Number.isFinite(ratio) && (ratio !== 0 || !residual.coefficient) ? ratio : null,
    tolerance: representable(budget) ? asNumber(budget) : null,
  };
}

/** Number of booked units is a posted balance (including its fractional part).
 * It is exact unless a provider separately documents a rounding rule. */
function priceEvidence(quantity: Decimal, priceText: string, currency: string) {
  const price = moneyTerm(priceText, currency);
  if (!price) return null;
  return {
    amount: multiply(quantity, price.amount),
    printedPriceUncertainty: multiply(magnitude(quantity), {
      coefficient: BigInt(5),
      exponent: price.amount.exponent - 1,
    }),
    accountingUncertainty: multiply(magnitude(quantity), price.budget),
  };
}

/** Classify rather than excuse a discrepancy that could result from a rounded
 * unit price. Neither uncertain quotes nor the floating-point representation
 * margin relax the accounting threshold of a separately declared amount. */
export function productComparison(
  quantity: Decimal,
  priceText: string,
  declared: MoneyTerm,
  currency: string,
) {
  const computed = priceEvidence(quantity, priceText, currency);
  if (!computed) return null;
  const residual = magnitude(add(declared.amount, negate(computed.amount)));
  const comparison = compareMoney({ amount: computed.amount, budget: zero }, declared, currency);
  const classification = !comparison.available
    ? 'UNREPRESENTABLE'
    : comparison.match
      ? 'WITHIN_AMOUNT_PRECISION'
      : compareDecimals(residual, add(declared.budget, computed.printedPriceUncertainty)) <= 0
        ? 'NEEDS_PRECISE_PRICE'
        : 'DISCREPANCY';
  return {
    classification,
    residual,
    amountBudget: declared.budget,
    printedPriceUncertainty: computed.printedPriceUncertainty,
  };
}

/** Compute a native market value and its accounting budget. An independent
 * amount takes precedence only after comparison with the quantity and mark. */
export function assessedMark(
  quantity: Decimal | null,
  price: string,
  declared: string,
  currency: string,
): MoneyTerm | null {
  const quoted = moneyTerm(declared, currency);
  if (declared.trim() && !quoted) return null;
  if (quantity && price.trim()) {
    if (quoted) {
      const comparison = productComparison(quantity, price, quoted, currency);
      if (comparison?.classification !== 'WITHIN_AMOUNT_PRECISION') return null;
    } else {
      const computed = priceEvidence(quantity, price, currency);
      if (!computed || !moneyRepresentable(computed.amount, currency)) return null;
      return {
        amount: computed.amount,
        budget: smaller(computed.accountingUncertainty, multiply(minorUnits.get(currency)!, half)),
      };
    }
  }
  return quoted && moneyRepresentable(quoted.amount, currency) ? quoted : null;
}
