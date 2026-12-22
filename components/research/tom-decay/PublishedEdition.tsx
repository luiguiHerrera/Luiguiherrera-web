import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getRouteMetadata, getSeoRoute } from "@/lib/seo/site";
import { tomDecayEditorial } from "@/lib/research/tom-decay/editorial";
import { frozenTomDecaySources } from "@/lib/research/tom-decay/generated/frozen-sources";
import { parseCsv } from "@/lib/research/tom-decay/parse";
import { EditionReader } from "./EditionReader";

type Lang = keyof typeof tomDecayEditorial;
const assets = "/research/tom-decay/edition-040";

export function editionMetadata(lang: Lang): Metadata {
  const issue = tomDecayEditorial[lang];
  const base = getRouteMetadata(issue.pathname);
  const description = getSeoRoute(issue.pathname)!.description;
  const images = [{ url: assets + "/card-" + lang + ".png", width: 1200, height: 630 }];
  return {
    ...base,
    openGraph: {
      ...base.openGraph, type: "article", title: issue.headline, description, images,
      publishedTime: issue.publishedAt, modifiedTime: issue.modifiedAt,
    },
    twitter: { card: "summary_large_image", title: issue.headline, description, images },
  };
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

export function PublishedEdition({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const article = readFileSync(join(process.cwd(), "lib/research/tom-decay/edition", lang + ".html"), "utf8");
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
  return (
    <div className="tom-issue" lang={lang}>
      <link rel="stylesheet" href={assets + "/article.css"} precedence="article" />
      <a className="skip" href="#lectura">{es ? "Ir a la investigación" : "Skip to article"}</a>
      <div id="edition">
        <article id="portada" dangerouslySetInnerHTML={{ __html: article }} />
        <footer><span>Luigui Herrera</span><span>qtomdecay 0.4.0 · {es ? "Revisión editorial" : "Editorial revision"}</span><a href={es ? "/recursos#stata" : "/en/resources#stata"}>{es ? "qtomdecay en Recursos" : "qtomdecay in Resources"}</a></footer>
        <dialog id="code-dialog" aria-labelledby="code-title">
          <form method="dialog" className="dialog-top">
            <h2 id="code-title" /><button aria-label={es ? "Cerrar" : "Close"}>×</button>
          </form>
          <pre id="code-body" tabIndex={0} /><a id="get-code" className="link" download>{es ? "Descargar archivo" : "Download file"}</a>
        </dialog>
        <script id="chart-series" type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify(series).replaceAll("<", "\\u003c") }} />
        <EditionReader lang={lang} />
      </div>
    </div>
  );
}
