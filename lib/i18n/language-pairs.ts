import { reportLanguagePairs } from "../reports/english-report-paths.ts";
import { trendCatalog, trendPath, trendsMethodologyPath } from "../trends/catalog.ts";

export const bilingualRoutePairs = [
  { es: "/", en: "/en" },
  { es: "/empezar", en: "/en/start" },
  { es: "/presupuesto", en: "/en/budget" },
  { es: "/deudas", en: "/en/debt" },
  { es: "/diagnostico", en: "/en/diagnostic" },
  { es: "/inversionista", en: "/en/investor" },
  { es: "/fragilidad-de-portafolio", en: "/en/portfolio-fragility" },
  { es: "/simuladordedecisiones", en: "/en/financial-decision-simulator" },
  { es: "/protege-tu-dinero", en: "/en/protect-your-money" },
  { es: "/dashboard", en: "/en/dashboard" },
  { es: "/analisisyperpectivas", en: "/en/reports" },
  { es: "/analisiscuantitativo", en: "/en/quantitative-analysis" },
  { es: "/tendencias", en: "/en/trends" },
  { es: trendsMethodologyPath("es"), en: trendsMethodologyPath("en") },
  ...trendCatalog.map((trend) => ({ es: trendPath(trend, "es"), en: trendPath(trend, "en") })),
  { es: "/recursos", en: "/en/resources" },
  { es: "/sobre-mi", en: "/en/about" },
  { es: "/metodologia", en: "/en/methodology" },
  { es: "/investigacion", en: "/en/research" },
  { es: "/investigacion/cien-acciones-nasdaq", en: "/en/research/one-hundred-nasdaq-shares" },
  { es: "/investigacion/td3", en: "/en/research/td3" },
  { es: "/investigacion/el-fantasma-de-una-anomalia", en: "/en/research/the-ghost-of-an-anomaly" },
  ...reportLanguagePairs,
  { es: "/legal", en: "/en/legal" },
] as const;

export type BilingualRouteLocale = keyof (typeof bilingualRoutePairs)[number];

export function findBilingualRoutePair(pathname: string) {
  return bilingualRoutePairs.find((pair) => pair.es === pathname || pair.en === pathname);
}

export function getTranslatedPathname(pathname: string, targetLocale: BilingualRouteLocale) {
  return findBilingualRoutePair(pathname)?.[targetLocale];
}
