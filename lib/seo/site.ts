import type { Metadata } from "next";
import { trendCatalog, trendPath, trendsMethodologyPath } from "../trends/catalog.ts";
import {
  bilingualRoutePairs,
  findBilingualRoutePair,
  getTranslatedPathname,
} from "../i18n/language-pairs.ts";

export const SITE_URL = "https://www.luiguiherrera.com";
export const SITE_NAME = "Luigui Herrera";

const siteIcons: Metadata["icons"] = {
  icon: [
    {
      url: "/brand/luigui-herrera/v1/luigui-herrera-favicon.ico",
      type: "image/x-icon",
      sizes: "any",
    },
    {
      url: "/brand/luigui-herrera/v1/luigui-herrera-android-icon-192.png",
      type: "image/png",
      sizes: "192x192",
    },
    {
      url: "/brand/luigui-herrera/v1/luigui-herrera-android-icon-512.png",
      type: "image/png",
      sizes: "512x512",
    },
  ],
  apple: [
    {
      url: "/brand/luigui-herrera/v1/luigui-herrera-apple-touch-icon-180.png",
      type: "image/png",
      sizes: "180x180",
    },
  ],
};

export type SeoLanguage = "es" | "en";
export type SeoPageType = "website" | "article";

export type SeoRouteDefinition = {
  pathname: string;
  language: SeoLanguage;
  title: string;
  description: string;
  alternatePathname?: string;
  type?: SeoPageType;
  socialTitle?: string;
  socialDescription?: string;
  socialCard?: "summary" | "summary_large_image";
};

const seoRouteContent: readonly Omit<SeoRouteDefinition, "alternatePathname">[] = [
  { pathname: "/sobre-mi", language: "es", title: "Sobre mí | Luigui Herrera", description: "Mi forma de entender los mercados, cuestionar los supuestos y poner el riesgo sobre la mesa." },
  { pathname: "/en/about", language: "en", title: "About me | Luigui Herrera", description: "How I approach markets, question assumptions and put risk on the table." },
  ...(["es", "en"] as const).flatMap((language) => [
    { pathname: trendsMethodologyPath(language), language, title: language === "es" ? "Metodología de Tendencias | Evidencia y datos 13F" : "Trends methodology | Evidence and 13F data", description: language === "es" ? "Criterios editoriales, universo de gestores, tratamiento de enmiendas y límites de los datos SEC EDGAR." : "Editorial criteria, manager universe, amendment handling and the limits of SEC EDGAR data." },
    ...trendCatalog.map((trend) => ({ pathname: trendPath(trend, language), language, title: `${trend.name[language]} | ${language === "es" ? "Tendencias" : "Trends"}`, description: language === "es" ? `Analiza ${trend.name.es.toLowerCase()}: cambio, evidencia, cadena de valor, capital divulgado, vehículos y riesgos que podrían invalidar la hipótesis.` : `Explore ${trend.name.en.toLowerCase()}: change, evidence, the value chain, disclosed capital, vehicles and risks that could invalidate the hypothesis.` })),
  ]),
  {
    pathname: "/",
    language: "es",
    title: "Herramientas para inversionistas | Riesgo, mercado y finanzas personales",
    description:
      "Herramientas educativas para ordenar presupuesto, deudas, perfil de riesgo, protección del capital, informes de mercado, dashboard, niveles estadísticos e investigación cuantitativa.",
  },
  {
    pathname: "/en",
    language: "en",
    title: "Investor tools | Risk, markets and personal finance",
    description:
      "Educational tools for budgeting, debt, investor diagnostics, capital protection, market reports, statistical levels and quantitative research.",
  },
  {
    pathname: "/empezar",
    language: "es",
    title: "Finanzas personales | Encuentra tu primer paso",
    description:
      "Ruta guiada para elegir entre presupuesto, deudas, fondo de emergencia y preparación para invertir según tu situación financiera.",
  },
  {
    pathname: "/en/start",
    language: "en",
    title: "Personal finance | Find your first step",
    description:
      "A guided path to choose between budgeting, debt, an emergency fund and investment readiness based on your financial situation.",
  },
  {
    pathname: "/presupuesto",
    language: "es",
    title: "Presupuesto personal | Simulador de ingresos, gastos y ahorro",
    description:
      "Simulador de presupuesto personal para distribuir ingresos, detectar gastos no mensuales, calcular gastos hormiga y ordenar ahorro, protección financiera e inversión.",
  },
  {
    pathname: "/en/budget",
    language: "en",
    title: "Personal budget planner | Income, expenses and savings",
    description:
      "Plan income and expenses, account for non-monthly costs, estimate small recurring expenses and organize saving, protection and investing.",
  },
  {
    pathname: "/deudas",
    language: "es",
    title: "Gestión de deudas | Avalancha, bola de nieve y flujo mensual",
    description:
      "Herramienta educativa para evaluar deudas, pagos mínimos, flujo mensual, avalancha, bola de nieve, abonos extraordinarios y rentabilidad mínima comparable.",
  },
  {
    pathname: "/en/debt",
    language: "en",
    title: "Debt management | Avalanche, snowball and cash flow",
    description:
      "Compare debt payoff methods, minimum payments, extra contributions and the return an investment would need to justify delaying repayment.",
  },
  {
    pathname: "/diagnostico",
    language: "es",
    title: "Diagnóstico del inversionista | Riesgo, horizonte y capacidad",
    description:
      "Diagnóstico educativo para ordenar horizonte, liquidez, experiencia, tolerancia psicológica, sesgos y capacidad real antes de invertir.",
  },
  {
    pathname: "/en/diagnostic",
    language: "en",
    title: "Investor diagnostic | Risk, horizon and capacity",
    description:
      "Organize your time horizon, liquidity, experience, psychological tolerance, behavioral biases and real capacity for investment risk.",
  },
  {
    pathname: "/inversionista",
    language: "es",
    title: "Área inversionista | Mercado, informes y análisis cuantitativo",
    description:
      "Acceso educativo a dashboard de mercado, informes, niveles estadísticos, tendencias e investigación cuantitativa para inversionistas.",
  },
  {
    pathname: "/en/investor",
    language: "en",
    title: "Investor area | Markets, reports and quantitative research",
    description:
      "Explore the market dashboard, reports, statistical levels, trends and quantitative research without treating them as automatic signals.",
  },
  {
    pathname: "/fragilidad-de-portafolio",
    language: "es",
    title: "Fragilidad de portafolio | Diversificación, correlación y stress",
    description:
      "Analiza concentración, diversificación, correlación, contribución al riesgo, drawdown y stress de cartera con datos incluidos o históricos locales.",
  },
  {
    pathname: "/en/portfolio-fragility",
    language: "en",
    title: "Portfolio fragility | Diversification, correlation and stress",
    description:
      "Analyze portfolio concentration, diversification, correlation, risk contribution, drawdown, and stress with bundled or local historical data.",
  },
  {
    pathname: "/simuladordedecisiones",
    language: "es",
    title: "Simulador de decisiones financieras | Protección",
    description:
      "Simulador educativo de decisiones financieras para revisar deuda, productos con referidos, finca raíz, ETF, portafolio familiar y señales de alerta antes de invertir.",
  },
  {
    pathname: "/en/financial-decision-simulator",
    language: "en",
    title: "Financial decision simulator | Risk protection",
    description:
      "Practice educational cases involving debt, referral products, real estate, ETFs, family portfolios and warning signs before committing capital.",
  },
  {
    pathname: "/protege-tu-dinero",
    language: "es",
    title: "Protege tu dinero | Diligencia previa y actuación",
    description:
      "Revisa una propuesta de inversión según su servicio y jurisdicción. Consulta fuentes oficiales y medidas si ya entregaste dinero.",
  },
  {
    pathname: "/en/protect-your-money",
    language: "en",
    title: "Protect your money | Due diligence and response",
    description:
      "Review an investment offer by service and jurisdiction. Find official sources and practical steps if you have already sent money.",
  },
  {
    pathname: "/dashboard",
    language: "es",
    title: "Dashboard de régimen de mercado | VIX, rotación, flujos y GLD",
    description:
      "Dashboard educativo de régimen de mercado con rotación sectorial, amplitud, VIX, estructura de volatilidad, BTC ETF flows y proxy de presión de flujos en GLD.",
  },
  {
    pathname: "/en/dashboard",
    language: "en",
    title: "Market regime dashboard | VIX, rotation, flows and GLD",
    description:
      "An educational market regime dashboard covering sector rotation, breadth, VIX structure, Bitcoin ETF flows and a GLD flow-pressure proxy.",
  },
  {
    pathname: "/analisisyperpectivas",
    language: "es",
    title: "Análisis y perspectivas | Luigui Herrera",
    description: "Archivo de informes de mercado multi-activo con lecturas editoriales por mes.",
    socialDescription: "Lecturas de mercado cargadas por mes, con informes actuales y archivados.",
  },
  {
    pathname: "/en/reports",
    language: "en",
    title: "Reports | Luigui Herrera",
    description: "A clear view of what changed, what matters, and the context behind the market. Read the current English market report and browse available previous editions.",
  },
  {
    pathname: "/en/weekly-report",
    language: "en",
    title: "Weekly market report | Multi-asset context and scenarios",
    description:
      "A weekly educational reading of market regime, ETFs, sectors, volatility, flows, statistical levels, seasonality and upcoming events.",
  },
  {
    pathname: "/analisiscuantitativo",
    language: "es",
    title: "Análisis cuantitativo | Precio, riesgo y estacionalidad",
    description:
      "Analiza precio, niveles históricos, percentiles, drawdown y estacionalidad. Compara horizontes y correlaciones entre activos.",
  },
  {
    pathname: "/en/quantitative-analysis",
    language: "en",
    title: "Quantitative analysis | Price, risk and seasonality",
    description:
      "Analyze price, historical levels, percentiles, drawdown and seasonality. Compare horizons and correlations across assets.",
  },
  {
    pathname: "/tendencias",
    language: "es",
    title: "Tendencias | Cambios estructurales, evidencia y capital divulgado",
    description:
      "Explora cambios estructurales, evidencia, captura de valor, posiciones 13F divulgadas y riesgos para construir hipótesis de inversión prudentes.",
  },
  {
    pathname: "/en/trends",
    language: "en",
    title: "Trends | Structural change, evidence and disclosed capital",
    description:
      "Explore structural change, evidence, value capture, disclosed 13F holdings and risks to build prudent investment hypotheses.",
  },
  {
    pathname: "/recursos",
    language: "es",
    title: "Recursos para inversionistas | Scripts TradingView y herramientas",
    description:
      "Scripts de TradingView, código en Python para evaluar TD3 y el paquete qtomdecay en Stata para estudiar el cambio de mes.",
  },
  {
    pathname: "/en/resources",
    language: "en",
    title: "Investor resources | TradingView scripts and tools",
    description:
      "TradingView scripts, Python code for evaluating TD3 and the qtomdecay Stata package for studying the turn of the month.",
  },
  {
    pathname: "/metodologia",
    language: "es",
    title: "Metodología | Observar, cuantificar, cuestionar",
    description:
      "Mi forma de estudiar los mercados, construir herramientas y poner a prueba mis hipótesis.",
  },
  {
    pathname: "/en/methodology",
    language: "en",
    title: "Methodology | Observe, quantify, question",
    description:
      "My way of studying markets, building tools and putting my hypotheses to the test.",
  },
  {
    pathname: "/investigacion",
    language: "es",
    title: "Investigación cuantitativa | Estudios reproducibles",
    description:
      "Investigaciones cuantitativas reproducibles sobre evaluación de estrategias, estabilidad temporal de anomalías, replicación independiente y límites de lo que la evidencia permite afirmar.",
  },
  {
    pathname: "/en/research",
    language: "en",
    title: "Quantitative research | Reproducible studies",
    description:
      "Reproducible quantitative research on strategy evaluation, the temporal stability of anomalies, independent replication and the limits of what the evidence supports.",
  },
  {
    pathname: "/investigacion/el-fantasma-de-una-anomalia",
    language: "es",
    title: "El fantasma de una anomalía | Turn-of-the-Month y decay del alpha",
    description:
      "Investigo cómo el efecto turn-of-the-month pasó de una prima fuerte durante décadas a ser indistinguible de cero en ventanas recientes, con replicación independiente y código reproducible en Stata.",
    type: "article",
    socialTitle: "El fantasma de una anomalía",
    socialDescription:
      "Un backtest largo puede conservar la memoria estadística de un mercado que ya no existe. Una investigación reproducible sobre el decay del turn-of-the-month.",
    socialCard: "summary_large_image",
  },
  {
    pathname: "/en/research/the-ghost-of-an-anomaly",
    language: "en",
    title: "The Ghost of an Anomaly | Turn-of-the-Month Alpha Decay",
    description:
      "A reproducible investigation of how the turn-of-the-month premium went from strong for decades to statistically indistinguishable from zero in recent windows, with independent replication and Stata verification.",
    type: "article",
    socialTitle: "The Ghost of an Anomaly",
    socialDescription:
      "A long backtest can preserve the statistical memory of a market that no longer exists. A reproducible study of turn-of-the-month decay.",
    socialCard: "summary_large_image",
  },
  {"pathname": "/investigacion/cien-acciones-nasdaq", "language": "es", "title": "¿Pueden desaparecer 100 acciones antes de que parpadees?", "description": "Qué revela la cola de órdenes sobre la liquidez visible diez milisegundos después.", "type": "article"},
  {"pathname": "/en/research/one-hundred-nasdaq-shares", "language": "en", "title": "Can 100 shares vanish before you blink?", "description": "What the order queue reveals about visible liquidity ten milliseconds later.", "type": "article"},
  {
    pathname: "/investigacion/td3",
    language: "es",
    title: "Evaluación realista de claims DRL | Market Lab",
    description:
      "Qué ventaja conserva TD3 frente a reglas de inversión sencillas al igualar fechas y costes, medir diez entrenamientos y comprobar la incertidumbre estadística.",
    type: "article",
  },
  {
    pathname: "/en/research/td3",
    language: "en",
    title: "Realistic evaluation of DRL portfolio claims | Market Lab",
    description:
      "Testing claims about TD3 portfolio allocation against simple rules with matched dates and costs, ten training runs and statistical controls.",
    type: "article",
  },
  {
    pathname: "/legal",
    language: "es",
    title: "Aviso legal | Privacidad, fuentes y límites de uso",
    description:
      "Consulta el alcance educativo del sitio, el tratamiento de datos, las fuentes utilizadas, los enlaces externos y los límites de responsabilidad.",
  },
  {
    pathname: "/en/legal",
    language: "en",
    title: "Legal notice | Privacy, sources and limits of use",
    description:
      "Read the site's educational scope, data handling, source policy, external-link terms and limits of responsibility.",
  },
];

export const seoRouteDefinitions: readonly SeoRouteDefinition[] = seoRouteContent.map((route) => {
  const targetLanguage = route.language === "es" ? "en" : "es";
  const alternatePathname = getTranslatedPathname(route.pathname, targetLanguage);
  return alternatePathname ? { ...route, alternatePathname } : route;
});

export const indexableRoutePaths = seoRouteDefinitions.map(({ pathname }) => pathname);

export const languagePairs = bilingualRoutePairs.map(({ es, en }) => [es, en] as const);

const routesByPathname = new Map(
  seoRouteDefinitions.map((route) => [route.pathname, route]),
);

const socialLocales: Record<SeoLanguage, string> = {
  es: "es_ES",
  en: "en_US",
};

export function absoluteUrl(pathname: string) {
  if (pathname === "/") return SITE_URL;
  return new URL(pathname, SITE_URL).toString();
}

export function getSeoRoute(pathname: string) {
  return routesByPathname.get(pathname);
}

export function languageAlternates(pathname: string) {
  const pair = findBilingualRoutePair(pathname);
  if (!pair) return null;
  return { es: absoluteUrl(pair.es), en: absoluteUrl(pair.en), "x-default": absoluteUrl(pair.es) };
}

export const seoCanonicalAliases: Readonly<Record<string, string>> = {
  "/en/market": "/en/dashboard",
  "/en/quant-lab": "/en/research/td3",
  "/mercado": "/dashboard",
  "/quant-lab": "/investigacion/td3",
};

export function canonicalLinkHeader(pathname: string) {
  const canonical = seoCanonicalAliases[pathname] ?? pathname;
  const alternates = languageAlternates(canonical);
  const links = [`<${absoluteUrl(canonical)}>; rel="canonical"`];
  if (alternates) {
    for (const [language, url] of Object.entries(alternates)) {
      links.push(`<${url}>; rel="alternate"; hreflang="${language}"`);
    }
  }
  return links.join(", ");
}

export function buildSeoMetadata(definition: SeoRouteDefinition): Metadata {
  const canonical = absoluteUrl(definition.pathname);
  const alternateRoute = definition.alternatePathname
    ? getSeoRoute(definition.alternatePathname)
    : undefined;
  const languages = languageAlternates(definition.pathname);

  return {
    title: definition.title,
    description: definition.description,
    icons: siteIcons,
    alternates: {
      canonical,
      ...(languages ? { languages } : {}),
    },
    openGraph: {
      siteName: SITE_NAME,
      title: definition.socialTitle ?? definition.title,
      description: definition.socialDescription ?? definition.description,
      url: canonical,
      locale: socialLocales[definition.language],
      ...(alternateRoute
        ? { alternateLocale: [socialLocales[alternateRoute.language]] }
        : {}),
      type: definition.type ?? "website",
    },
    twitter: {
      card: definition.socialCard ?? "summary",
      title: definition.socialTitle ?? definition.title,
      description: definition.socialDescription ?? definition.description,
    },
  };
}

export function getRouteMetadata(pathname: string): Metadata {
  const definition = getSeoRoute(pathname);
  if (!definition) throw new Error(`Missing SEO route definition for ${pathname}`);
  return buildSeoMetadata(definition);
}
