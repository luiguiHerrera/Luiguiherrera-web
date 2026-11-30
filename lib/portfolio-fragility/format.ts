export type Locale = "es" | "en";

const LOCALE_TAGS: Record<Locale, string> = { es: "es-ES", en: "en-US" };

export function createFormatters(locale: Locale) {
  const tag = LOCALE_TAGS[locale];
  const percent = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 1 });
  const decimal = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 });
  const twoDecimals = new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const scientific = new Intl.NumberFormat(tag, { notation: "scientific", maximumFractionDigits: 2 });
  function display(digits: number, percent = false) {
    const formatter = new Intl.NumberFormat(tag, {
      minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false,
      style: percent ? "percent" : "decimal",
    });
    const unit = formatter.formatToParts(1).filter(part => part.type === "literal" || part.type === "percentSign").map(part => part.value).join("");
    return (value: number) => {
      const magnitude = Math.abs(value) * (percent ? 100 : 1);
      if (value !== 0 && (magnitude < 0.5 * 10 ** -digits || magnitude >= 1e7)) {
        const scaled = percent ? value * 100 : value;
        return Number.isFinite(scaled) ? scientific.format(scaled) + unit : scientific.format(value) + " × 100" + unit;
      }
      return formatter.format(value);
    };
  }
  return {
    visible: display(2),
    visiblePct: display(2, true),
    correlation: display(3),
    riskPoints: display(4),
    ratio: display(4),
    pct: (value: number) => percent.format(value),
    number: (value: number) => decimal.format(value),
    multiplier: (value: number) => twoDecimals.format(value) + "×",
    hhi: (value: number) => new Intl.NumberFormat(tag, { maximumFractionDigits: 6 }).format(value),
    precise: (value: number) => new Intl.NumberFormat(tag, { maximumSignificantDigits: 17, useGrouping: false }).format(value),
    previewPct: (value: number) => new Intl.NumberFormat(tag, { style: "percent", ...(value > 0 && value < 0.000001 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 }), useGrouping: false }).format(value),
    precisePct: (value: number) => new Intl.NumberFormat(tag, { style: "percent", maximumSignificantDigits: 12, useGrouping: false }).format(value),
    signedPct: (value: number) => new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" }).format(value),
    points: (fraction: number) => new Intl.NumberFormat(tag, { maximumFractionDigits: 2, signDisplay: "exceptZero" }).format(fraction * 100) + (locale === "es" ? " puntos porcentuales" : " percentage points"),
  };
}
