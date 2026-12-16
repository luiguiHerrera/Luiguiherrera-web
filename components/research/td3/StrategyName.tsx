import { modelLabel } from "./models";

const names: Record<string, [string, string]> = {
  BuyHold_GLD: ["Comprar y mantener oro (GLD)", "Buy and hold gold (GLD)"],
  BuyHold_SPY: ["Comprar y mantener el S&P 500 (SPY)", "Buy and hold the S&P 500 (SPY)"],
  BuyHold_TLT: ["Comprar y mantener bonos (TLT)", "Buy and hold Treasuries (TLT)"],
  "BuyHold_BTC-USD": ["Comprar y mantener bitcoin", "Buy and hold bitcoin"],
  "60_40_SPY_TLT": ["60/40 acciones y bonos", "60/40 stocks and bonds"],
  Equal_Weight: ["Pesos iguales con efectivo", "Equal weight with cash"],
  Equal_Weight_Risky: ["Pesos iguales sin efectivo", "Equal weight without cash"],
  trend_spy_cash_12p: ["Tendencia SPY/CASH · 12 semanas", "Trend SPY/CASH · 12 weeks"],
  momentum_winner_12p: ["Momentum · 12 semanas", "Momentum · 12 weeks"],
  risk_adjusted_momentum_winner_12p_12p: ["Momentum ajustado por riesgo · 12 semanas", "Risk-adjusted momentum · 12 weeks"],
  rolling_markowitz_long_only_52p: ["Markowitz sin posiciones cortas · 52 semanas", "Long-only Markowitz · 52 weeks"],
  rolling_markowitz_min_variance_52p: ["Mínima varianza · 52 semanas", "Minimum variance · 52 weeks"],
  rolling_risk_parity_inverse_vol_12p: ["Pesos por volatilidad inversa · 12 semanas", "Inverse-volatility weights · 12 weeks"],
  defensive_risk_off_12p: ["Regla defensiva · 12 semanas", "Defensive risk-off · 12 weeks"],
};

export function StrategyName({id,lang}: {id:string; lang:"es" | "en"}) {
  const es = lang === "es";
  if (!id.startsWith("V")) return names[id][es ? 0 : 1];
  const version = id.split("_")[0];
  const cap = id.split("_cap_")[1];
  return <>TD3 {modelLabel(version,lang)}<small>{cap === "uncapped"
    ? (es ? "Sin tope por activo" : "No asset cap")
    : (es ? "Tope por activo " : "Asset cap ") + Number(cap.replace("p", ".")).toLocaleString(lang, {style: "percent"})}</small></>;
}
