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
