const descriptions: Record<string, [string,string]> = {
  V3: ["Indicadores macroeconómicos", "Macroeconomic indicators"],
  V4: ["Volatilidad GARCH", "GARCH volatility"],
  V5: ["Sin indicadores de volatilidad", "No volatility indicators"],
  V7: ["Macro y volatilidad GARCH", "Macro and GARCH volatility"],
  V8: ["Volatilidad EWMA y GARCH", "EWMA and GARCH volatility"],
};

export function modelLabel(version: string, lang: "es" | "en") {
  return version + ": " + descriptions[version][lang === "es" ? 0 : 1];
}
