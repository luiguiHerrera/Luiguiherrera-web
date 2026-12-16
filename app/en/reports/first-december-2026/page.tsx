import type { Metadata } from "next";
import { DecemberReportEdition } from "@/components/reports/DecemberReportEdition";
import { JsonLd } from "@/components/seo/JsonLd";
import { decemberEnglishEdition as edition, firstDecember2026Report as report } from "@/lib/reports/first-december-2026";
import { buildSeoMetadata } from "@/lib/seo/site";
import { buildArticleJsonLd } from "@/lib/seo/structured-data";

export const metadata: Metadata = {
  ...buildSeoMetadata({ pathname: edition.href, language: "en", title: edition.label + " | " + edition.title, description: edition.summary, type: "article" }),
  ...(report.publishedAt ? {} : { robots: { index: false, follow: false } }),
  other: { "report:edition_date": report.editionAt!, "report:editorial_cutoff": report.editorialCutoffAt!, "report:market_cutoff": report.automaticDataCutoffAt! },
};

export default function ReportPage() {
  return <>
    <JsonLd data={buildArticleJsonLd({ pathname: edition.href, name: edition.title, description: edition.summary, language: "en" }, "Article", { datePublished: report.publishedAt ?? undefined, dateModified: report.modifiedAt })} />
    <DecemberReportEdition language="en" />
  </>;
}
