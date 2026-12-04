import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  absoluteUrl,
  getSeoRoute,
  languageAlternates,
  SITE_NAME,
  SITE_URL,
} from "@/lib/seo/site";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
} from "@/lib/seo/structured-data";
import { tomDecayEditorial } from "../editorial";
import { frozenTomDecaySources } from "../generated/frozen-sources";
import { parseCsv } from "../parse";

const directory = join(process.cwd(), "lib/research/tom-decay/edition");
const assets = "/research/tom-decay/edition-040";

function escape(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function json(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

// These are the only series required on first paint. Full CSVs and code are served on demand.
function chartSeries(
  key: "rollingPremium" | "publicationAdjacentTests",
  fields: string[],
) {
  return (["yahoo", "french"] as const).map((id) =>
    parseCsv(frozenTomDecaySources[id][key], key).map((row) =>
      Object.fromEntries(fields.map((field) => [field, row[field]])),
    ),
  );
}

export function researchDocument(lang: keyof typeof tomDecayEditorial) {
  const es = lang === "es";
  const issue = tomDecayEditorial[lang];
  const route = getSeoRoute(issue.pathname)!;
  const alternates = languageAlternates(issue.pathname)!;
  const url = absoluteUrl(issue.pathname);
  const title = escape(route.title);
  const description = escape(route.description);
  const shareImage = absoluteUrl(assets + "/card-" + lang + ".png");
  const index = es ? "/investigacion" : "/en/research";
  const indexLabel = es ? "Investigación" : "Research";
  const home = es ? "/" : "/en";
  const article = readFileSync(
    join(directory, es ? "es.html" : "en.html"),
    "utf8",
  );
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      "@id": SITE_URL + "/#person",
      name: SITE_NAME,
      url: SITE_URL,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": SITE_URL + "/#website",
      name: SITE_NAME,
      url: SITE_URL,
    },
    buildArticleJsonLd(
      {
        pathname: issue.pathname,
        language: lang,
        name: issue.headline,
        description: route.description,
      },
      "TechArticle",
      {
        headline: issue.headline,
        datePublished: issue.publishedAt,
        dateModified: issue.modifiedAt,
      },
    ),
    buildBreadcrumbJsonLd(lang, [
      { name: SITE_NAME, pathname: home },
      { name: indexLabel, pathname: index },
      { name: issue.headline, pathname: issue.pathname },
    ]),
  ];
  const languages = (["es", "en"] as const)
    .map(
      (locale) =>
        `<a lang="${locale}" hreflang="${locale}" href="${tomDecayEditorial[locale].pathname}" ${locale === lang ? 'aria-current="page"' : ""}>${locale.toUpperCase()}</a>`,
    )
    .join("");
  const series = {
    rolling: chartSeries("rollingPremium", [
      "window_end",
      "tom_premium_daily",
      "ci95_lo",
      "ci95_hi",
    ]),
    adjacent: chartSeries("publicationAdjacentTests", [
      "change_b_minus_a",
      "change_hac_se",
    ]),
  };
  return new Response(
    `<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<link rel="canonical" href="${url}">
${Object.entries(alternates)
  .map(
    ([locale, href]) =>
      `<link rel="alternate" hreflang="${locale}" href="${href}">`,
  )
  .join("\n")}
<meta property="og:type" content="article"><meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="${es ? "es_ES" : "en_US"}"><meta property="og:locale:alternate" content="${es ? "en_US" : "es_ES"}">
<meta property="og:title" content="${escape(issue.headline)}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${shareImage}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="article:published_time" content="${issue.publishedAt}"><meta property="article:modified_time" content="${issue.modifiedAt}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escape(issue.headline)}">
<meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${shareImage}">
<link rel="stylesheet" href="${assets}/article.css">
<script type="application/ld+json">${json(schema)}</script>
<script defer src="${assets}/article.js"></script>
</head><body>
<a class="skip" href="#lectura">${es ? "Ir a la investigación" : "Skip to article"}</a>
<div id="edition"><header class="mast"><a href="${home}" class="wordmark">Luigui Herrera</a><span class="division" aria-hidden="true">/</span><a class="research-index" href="${index}">${indexLabel}</a>
<div class="mast-right"><nav class="languages" aria-label="${es ? "Idioma" : "Language"}">${languages}</nav></div></header>
${article}
<footer><span>Luigui Herrera</span><span>qtomdecay 0.4.0 · ${es ? "Revisión editorial" : "Editorial revision"}</span></footer>
<dialog id="code-dialog" aria-labelledby="code-title"><form method="dialog" class="dialog-top"><h2 id="code-title"></h2><button aria-label="${es ? "Cerrar" : "Close"}">×</button></form>
<pre id="code-body" tabindex="0"></pre><a id="get-code" class="link" download>${es ? "Descargar archivo" : "Download file"}</a></dialog></div>
<script id="chart-series" type="application/json">${json(series)}</script></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Language": lang,
      },
    },
  );
}
