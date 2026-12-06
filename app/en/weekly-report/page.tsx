import { JsonLd } from "@/components/seo/JsonLd";
import { buildArticleJsonLd } from "@/lib/seo/structured-data";
import { EnglishNovemberReportEdition } from "@/components/reports/EnglishNovemberReportEdition";
import { secondNovember2026EnglishReport as report } from "@/lib/reports/second-november-2026.en";
import { getRouteMetadata } from "@/lib/seo/site";

const routeMetadata = getRouteMetadata("/en/weekly-report");
export const metadata = {
  ...routeMetadata,
  title: `${report.title} | Luigui Herrera`,
  description: report.summary,
  openGraph: { ...routeMetadata.openGraph, title: report.title, description: report.summary },
  twitter: { ...routeMetadata.twitter, title: report.title, description: report.summary },
};

export default function WeeklyReportPage() {
  return <>
    <JsonLd data={buildArticleJsonLd({
      pathname: "/en/weekly-report", language: "en", name: report.title, description: report.summary,
    }, "Article", { datePublished: report.publishedAt ?? undefined, dateModified: report.modifiedAt ?? undefined })} />
    <EnglishNovemberReportEdition />
  </>;
}
