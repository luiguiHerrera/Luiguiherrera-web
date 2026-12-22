import { readFileSync } from "node:fs";
import {
  absoluteUrl,
  buildSeoMetadata,
  getSeoRoute,
  languageAlternates,
  seoRouteDefinitions,
  SITE_URL,
} from "../lib/seo/site.ts";
import {
  marketReports,
  reportHref,
  reportMetadataTitle,
} from "../lib/reports/market-reports.ts";
import { decemberEnglishEdition } from "../lib/reports/first-december-2026.ts";
import { secondDecemberEnglishEdition } from "../lib/reports/second-december-2026.ts";
import archive from "../lib/reports/english-archive-catalogue.json" with { type: "json" };
import { bilingualRoutePairs } from "../lib/i18n/language-pairs.ts";
import { translatePathname } from "../lib/i18n/routes.ts";
import { trendCatalog, trendPath, trendsMethodologyPath } from "../lib/trends/catalog.ts";
import nextConfig from "../next.config.ts";

const expectedStaticRoutes = [
  ...(["es", "en"] as const).flatMap((locale) => [trendsMethodologyPath(locale), ...trendCatalog.map((trend) => trendPath(trend, locale))]),
  "/",
  "/en",
  "/empezar",
  "/en/start",
  "/presupuesto",
  "/en/budget",
  "/deudas",
  "/en/debt",
  "/diagnostico",
  "/en/diagnostic",
  "/fragilidad-de-portafolio",
  "/en/portfolio-fragility",
  "/inversionista",
  "/en/investor",
  "/simuladordedecisiones",
  "/en/financial-decision-simulator",
  "/protege-tu-dinero",
  "/en/protect-your-money",
  "/dashboard",
  "/en/dashboard",
  "/analisisyperpectivas",
  "/en/reports",
  "/en/weekly-report",
  "/analisiscuantitativo",
  "/en/quantitative-analysis",
  "/tendencias",
  "/en/trends",
  "/sobre-mi",
  "/en/about",
  "/recursos",
  "/en/resources",
  "/metodologia",
  "/en/methodology",
  "/investigacion",
  "/en/research",
  "/investigacion/cien-acciones-nasdaq",
  "/en/research/one-hundred-nasdaq-shares",
  "/investigacion/td3",
  "/en/research/td3",
  "/investigacion/el-fantasma-de-una-anomalia",
  "/en/research/the-ghost-of-an-anomaly",
  "/legal",
  "/en/legal",
] as const;

const errors: string[] = [];
const redirects = await nextConfig.redirects?.() ?? [];
for (const [source, destination] of [
  ["/proteccion", "/simuladordedecisiones"],
  ["/en/protection", "/en/financial-decision-simulator"],
]) {
  if (!redirects.some((rule) => rule.source === source && rule.destination === destination && "permanent" in rule && rule.permanent)) {
    errors.push(`Missing permanent redirect from ${source} to ${destination}`);
  }
}
const reportPathnames = marketReports.map(reportHref);
const staticPathnames = seoRouteDefinitions.map(({ pathname }) => pathname);
const pathnames = [
  ...staticPathnames,
  ...reportPathnames,
  ...archive.map(report => report.href),
  decemberEnglishEdition.href,
  secondDecemberEnglishEdition.href,
];
const duplicates = pathnames.filter((pathname, index) => pathnames.indexOf(pathname) !== index);

function hasDuplicateTitleParts(title: string) {
  const normalizedParts = title
    .split("|")
    .map((part) => part.trim().replace(/\s+/g, " ").toLocaleLowerCase())
    .filter(Boolean);
  return new Set(normalizedParts).size !== normalizedParts.length;
}

if (duplicates.length) {
  errors.push(`Duplicate route definitions: ${[...new Set(duplicates)].join(", ")}`);
}

for (const pathname of expectedStaticRoutes) {
  const route = getSeoRoute(pathname);
  if (!route) {
    errors.push(`Missing metadata for ${pathname}`);
    continue;
  }

  if (pathname.startsWith("/en") && route.language !== "en") {
    errors.push(`English route has non-English metadata: ${pathname}`);
  }

  const metadata = buildSeoMetadata(route);
  const canonical = metadata.alternates?.canonical?.toString();
  if (canonical !== SITE_URL && !canonical?.startsWith(`${SITE_URL}/`)) {
    errors.push(`Canonical is not absolute for ${pathname}: ${canonical ?? "missing"}`);
  }

  if (route.alternatePathname) {
    if (translatePathname(route.alternatePathname, route.language) !== pathname) {
      errors.push(`Non-reciprocal hreflang pair: ${pathname} -> ${route.alternatePathname}`);
    }
  } else if (languageAlternates(pathname)) {
    errors.push(`Unpaired route received language alternates: ${pathname}`);
  }
}

const unexpectedRoutes = staticPathnames.filter(
  (pathname) => !expectedStaticRoutes.includes(pathname as (typeof expectedStaticRoutes)[number]),
);
if (unexpectedRoutes.length) {
  errors.push(`Unexpected indexable route definitions: ${unexpectedRoutes.join(", ")}`);
}

const expectedPairCount = 21 + trendCatalog.length + 1 + archive.length + 3;
if (bilingualRoutePairs.length !== expectedPairCount) errors.push("Incorrect number of bilingual pairs");
for (const report of archive) {
  if (translatePathname(report.spanishHref, "en") !== report.href) errors.push("Archive pair mismatch: " + report.href);
}
for (const { es, en } of bilingualRoutePairs) {
  if (!pathnames.includes(es) || !pathnames.includes(en)
      || languageAlternates(en)?.es !== absoluteUrl(es) || languageAlternates(es)?.en !== absoluteUrl(en)) {
    errors.push(`Non-reciprocal pair: ${es} / ${en}`);
  }
}

for (const pathname of pathnames) {
  const pair = bilingualRoutePairs.find(({ es, en }) => es === pathname || en === pathname);
  const isEnglishPath = pathname === "/en" || pathname.startsWith("/en/");
  const expectedEs = pair?.es ?? (isEnglishPath ? "/" : pathname);
  const expectedEn = pair?.en ?? (isEnglishPath ? pathname : "/en");
  const translatedEs = translatePathname(pathname, "es");
  const translatedEn = translatePathname(pathname, "en");

  if (translatedEs !== expectedEs || translatedEn !== expectedEn) {
    errors.push(
      `Language selector mismatch for ${pathname}: `
      + `es=${translatedEs} (expected ${expectedEs}), en=${translatedEn} (expected ${expectedEn})`,
    );
  }
}

for (const route of seoRouteDefinitions) {
  if (absoluteUrl(route.pathname) !== buildSeoMetadata(route).alternates?.canonical?.toString()) {
    errors.push(`Canonical mismatch for ${route.pathname}`);
  }
}

for (const report of marketReports) {
  const pathname = reportHref(report);
  const title = reportMetadataTitle(report);
  const metadata = buildSeoMetadata({
    pathname,
    language: "es",
    title,
    description: report.summary,
    socialTitle: report.title,
    type: "article",
  });
  const socialTitles = [
    title,
    metadata.openGraph?.title?.toString() ?? "",
    metadata.twitter?.title?.toString() ?? "",
  ];
  if (socialTitles.some(hasDuplicateTitleParts)) {
    errors.push(`Duplicate title segment for report ${pathname}: ${socialTitles.join(" / ")}`);
  }
  if (metadata.alternates?.canonical?.toString() !== absoluteUrl(pathname)) {
    errors.push(`Canonical mismatch for report ${pathname}`);
  }
  if (!metadata.alternates?.languages?.en) {
    errors.push(`Missing report translation: ${pathname}`);
  }
}

type ExpectedReportHeaders = {
  canonical?: string;
  robots?: string;
};

const expectedReportHeaders = new Map<string, ExpectedReportHeaders>([
  ["/reports/primer-informe-diciembre-2026-chart-data.json", { robots: "noindex, follow" }],
  ["/reports/segundo-informe-diciembre-2026-chart-data.json", { robots: "noindex, follow" }],
  ["/reports/primer-informe-diciembre-2026.html", { robots: "noindex, nofollow" }],
  ["/reports/primer-informe-diciembre-2026.pdf", { robots: "noindex, nofollow" }],
  ["/reports/first-december-2026.pdf", { robots: "noindex, nofollow" }],
  ["/reports/segundo-informe-diciembre-2026.html", { robots: "noindex, nofollow" }],
  ["/reports/segundo-informe-diciembre-2026.pdf", { robots: "noindex, nofollow" }],
  ["/reports/second-december-2026.html", { robots: "noindex, nofollow" }],
  ["/reports/second-december-2026.pdf", { robots: "noindex, nofollow" }],
]);
for (const report of marketReports) {
  const canonicalUrl = absoluteUrl(reportHref(report));
  const canonicalHeader = `<${canonicalUrl}>; rel="canonical"`;

  if (report.htmlHref) {
    expectedReportHeaders.set(report.htmlHref, { canonical: canonicalHeader });
    const downloadableHtml = readFileSync(
      new URL(`../public${report.htmlHref}`, import.meta.url),
      "utf8",
    );
    if (!downloadableHtml.includes(`<link rel="canonical" href="${canonicalUrl}">`)) {
      errors.push(`HTML canonical mismatch for ${report.htmlHref}`);
    }
  }
  if (report.pdfHref && !expectedReportHeaders.has(report.pdfHref)) {
    expectedReportHeaders.set(report.pdfHref, { canonical: canonicalHeader });
  }
  if (report.markdownHref) {
    expectedReportHeaders.set(report.markdownHref, { robots: "noindex, follow" });
  }
  if (report.calendarHref) {
    expectedReportHeaders.set(report.calendarHref, { robots: "noindex, follow" });
  }
}

const headerRules = nextConfig.headers ? await nextConfig.headers() : [];
const reportHeaderRules = headerRules.filter(({ source }) => source.startsWith("/reports/") && source !== "/reports/:edition.en.:format(md|ics)");
const expectedReportSources = new Set(expectedReportHeaders.keys());

for (const rule of headerRules) {
  const hasCanonical = rule.headers.some(
    ({ key, value }) =>
      key.toLocaleLowerCase() === "link"
      && value.toLocaleLowerCase().includes('rel="canonical"'),
  );
  const hasNoindex = rule.headers.some(
    ({ key, value }) =>
      key.toLocaleLowerCase() === "x-robots-tag"
      && value.toLocaleLowerCase().includes("noindex"),
  );
  if (hasCanonical && hasNoindex) {
    errors.push(`Header rule combines canonical and noindex: ${rule.source}`);
  }
}

for (const rule of reportHeaderRules) {
  if (!expectedReportSources.has(rule.source)) {
    errors.push(`Unexpected or overly broad report header rule: ${rule.source}`);
  }
}

for (const [source, expected] of expectedReportHeaders) {
  const matchingRules = reportHeaderRules.filter((rule) => rule.source === source);
  if (matchingRules.length !== 1) {
    errors.push(`Expected one exact header rule for ${source}, found ${matchingRules.length}`);
    continue;
  }

  const configuredHeaders = matchingRules[0].headers;
  const duplicateKeys = configuredHeaders
    .map(({ key }) => key.toLocaleLowerCase())
    .filter((key, index, keys) => keys.indexOf(key) !== index);
  if (duplicateKeys.length) {
    errors.push(`Duplicate headers for ${source}: ${[...new Set(duplicateKeys)].join(", ")}`);
  }

  const link = configuredHeaders.find(({ key }) => key.toLocaleLowerCase() === "link")?.value;
  const robots = configuredHeaders.find(
    ({ key }) => key.toLocaleLowerCase() === "x-robots-tag",
  )?.value;

  if (link !== expected.canonical) {
    errors.push(
      `Canonical HTTP header mismatch for ${source}: ${link ?? "missing"} `
        + `(expected ${expected.canonical ?? "none"})`,
    );
  }
  if (robots !== expected.robots) {
    errors.push(
      `X-Robots-Tag mismatch for ${source}: ${robots ?? "missing"} `
        + `(expected ${expected.robots ?? "none"})`,
    );
  }
  if (link && robots?.toLocaleLowerCase().includes("noindex")) {
    errors.push(`Resource combines canonical and noindex: ${source}`);
  }
  if (pathnames.includes(source)) {
    errors.push(`Downloadable resource must remain outside indexable sitemap paths: ${source}`);
  }
}

for (const source of ["/reports/manifest.json", "/llms.txt"]) {
  const indexingHeaders = headerRules
    .filter((rule) => rule.source === source || rule.source === "/:path*")
    .flatMap((rule) => rule.headers)
    .filter(({ key }) => ["link", "x-robots-tag"].includes(key.toLocaleLowerCase()));
  if (indexingHeaders.length) {
    errors.push(`${source} received report indexing headers`);
  }
}

if (errors.length) {
  console.error(`SEO validation failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

console.log(
  `SEO validation passed: ${pathnames.length} indexable routes, `
    + `${bilingualRoutePairs.length} reciprocal language pairs.`,
);
