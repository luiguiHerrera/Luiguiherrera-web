export type ChartDomain = readonly [number, number];

export function chartScale(values: readonly (number | null)[], domain?: ChartDomain) {
  let min = 0, max = 0;
  for (const value of values) {
    if (value === null) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  [min, max] = domain ?? [min, max];
  // Scale the endpoints first so opposite signs near MAX_VALUE never overflow the span.
  const unit = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const low = min / unit, high = max / unit;
  const at = (value: number) => low === high ? 0 : 100 * ((value / unit - low) / (high - low));
  const zero = at(0);
  const ticks = [...new Set([min, 0, max])].map(value => ({ value, position: at(value) }));
  function range(start: number, end: number) {
    const first = at(start), last = at(end);
    return { left: Math.min(first, last), width: Math.abs(last - first) };
  }
  return { at, zero, ticks, range };
}
