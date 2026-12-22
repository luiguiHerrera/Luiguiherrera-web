import { SecondDecemberReportEdition } from "@/components/reports/SecondDecemberReportEdition";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { DecemberReportEdition } from "@/components/reports/DecemberReportEdition";
import { MarketReportContent } from "@/components/reports/MarketReportContent";
import {
  getAdjacentReports,
  getMarketReportBySlug,
  marketReports,
  reportDisplayName,
  reportHref,
  reportMetadataTitle,
} from "@/lib/reports/market-reports";
import { getHistoricalAutomaticReadings } from "@/lib/reports/historical-automatic-readings";
import { buildArticleJsonLd, buildBreadcrumbJsonLd, buildWebPageJsonLd } from "@/lib/seo/structured-data";
import { absoluteUrl, buildSeoMetadata } from "@/lib/seo/site";
import premiumStyles from "@/components/reports/report-premium.module.css";

type ReportPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return marketReports.map((report) => ({ slug: report.id }));
}

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  const { slug } = await params;
  const report = getMarketReportBySlug(slug);
  if (!report) return {};
  const canonical = reportHref(report);

  const metadata = buildSeoMetadata({
    pathname: canonical,
    language: "es",
    title: reportMetadataTitle(report),
    description: report.summary,
    socialTitle: report.title,
    type: "article",
  });
  const editionMetadata: Metadata = report.editionAt ? {
    ...metadata,
    other: {
      "report:edition_date": report.editionAt,
      "report:editorial_cutoff": report.editorialCutoffAt ?? "",
      "report:market_cutoff": report.automaticDataCutoffAt ?? "",
      ...(report.publishedAt ? { "report:web_published_at": report.publishedAt } : {}),
    },
  } : metadata;
  return report.publishedAt ? editionMetadata : { ...editionMetadata, robots: { index: false, follow: false } };
}

export default async function MarketReportPage({ params }: ReportPageProps) {
  const { slug } = await params;
  const report = getMarketReportBySlug(slug);
  if (!report) notFound();

  const { nextReport, previousReport } = getAdjacentReports(report.id);
  const automaticReadings = getHistoricalAutomaticReadings(report.id);
  const pathname = reportHref(report);
  const canonical = absoluteUrl(pathname);
  const second = report.id === "segundo-informe-diciembre-2026";
  const isDecemberEdition = second || report.id === "primer-informe-diciembre-2026";
  const pageStyle = report.id === "segundo-informe-noviembre-2026"
    ? premiumStyles.page
    : "mx-auto w-full max-w-7xl overflow-x-hidden px-4 py-8 md:px-5 md:py-14";

  return (
    <div className={isDecemberEdition ? undefined : pageStyle}>
      <JsonLd
        data={[
          buildWebPageJsonLd({
            pathname,
            name: reportDisplayName(report),
            description: report.summary,
            language: "es",
          }),
          buildBreadcrumbJsonLd("es", [
            { name: "Inicio", pathname: "/" },
            { name: "Análisis y perspectivas", pathname: "/analisisyperpectivas" },
            { name: reportDisplayName(report), pathname },
          ]),
          buildArticleJsonLd({
            pathname,
            name: report.title,
            description: report.summary,
            language: "es",
          }, "Article", {
            headline: report.title,
            description: report.summary,
            url: canonical,
            datePublished: report.publishedAt ?? undefined,
            dateModified: report.modifiedAt,
            mainEntityOfPage: canonical,
            about: (report.executiveSummary ?? report.assetReadings).map((item) =>
              "title" in item ? item.title : item.asset,
            ),
          }),
        ]}
      />
      {second ? <SecondDecemberReportEdition language="es" /> : isDecemberEdition ? (
        <DecemberReportEdition language="es" />
      ) : (
        <MarketReportContent
          automaticReadings={automaticReadings}
          nextReport={nextReport}
          previousReport={previousReport}
          report={report}
        />
      )}
    </div>
  );
}
