import type { Currency, PracticeLocale } from "./scenarios.ts";

export const copPerCurrency: Record<Currency, number> = { COP: 1, USD: 4_000, EUR: 4_400 };
export const languageTag = { es: "es-CO", en: "en-US" } as const;

export function convertMoney(amount: number, from: Currency, to: Currency) {
  return from === to ? amount : amount * copPerCurrency[from] / copPerCurrency[to];
}

export function presentMoney(amount: number, from: Currency, to: Currency, locale: PracticeLocale) {
  const digits = to === "COP" ? 0 : 2;
  const converted = convertMoney(amount, from, to);
  // Avoid a negative visual zero for small negative results.
  const value = Math.abs(converted) < 0.5 * 10 ** -digits ? 0 : converted;
  return new Intl.NumberFormat(languageTag[locale], {
    style: "currency", currency: to, currencyDisplay: "code", minimumFractionDigits: 0, maximumFractionDigits: digits,
  }).format(value);
}

export function presentNumber(value: number, locale: PracticeLocale, digits = 2) {
  return new Intl.NumberFormat(languageTag[locale], { maximumFractionDigits: digits }).format(value);
}

export function presentPercent(value: number, locale: PracticeLocale, digits = 2) {
  return new Intl.NumberFormat(languageTag[locale], { style: "percent", maximumFractionDigits: digits }).format(value / 100);
}
