import { secondDecemberEnglishEdition as decTwo, secondDecember2026Report } from "@/lib/reports/second-december-2026";
import { decemberEnglishEdition as december, firstDecember2026Report } from "@/lib/reports/first-december-2026";
import { ReportsArchive, type ArchiveReport } from "@/components/reports/ReportsArchive";
import { currentEnglishReport } from "@/lib/reports/english-reports";
import catalogue from "@/lib/reports/english-archive-catalogue.json";
import { secondNovember2026EnglishReport as edition } from "@/lib/reports/second-november-2026.en";
import { getRouteMetadata } from "@/lib/seo/site";

export const metadata = getRouteMetadata("/en/reports");

export default function ReportsPage() {
  const reports: ArchiveReport[] = [
    {
      id: secondDecember2026Report.id, title: decTwo.title, label: decTwo.label,
      summary: decTwo.summary, excerpt: decTwo.summary, monthKey: secondDecember2026Report.monthKey,
      monthLabel: "December 2026", editionAt: secondDecember2026Report.editionAt,
      publishedAt: secondDecember2026Report.publishedAt, status: secondDecember2026Report.status,
      href: decTwo.href, downloads: [{ label: "PDF", href: "/reports/second-december-2026.pdf" }],
    },
    {
      id: firstDecember2026Report.id, title: december.title, label: december.label,
      summary: december.summary, excerpt: december.summary, monthKey: firstDecember2026Report.monthKey,
      monthLabel: "December 2026", editionAt: firstDecember2026Report.editionAt,
      publishedAt: firstDecember2026Report.publishedAt, status: firstDecember2026Report.status,
      href: december.href, downloads: [{ label: "PDF", href: "/reports/first-december-2026.pdf" }],
    },
    {
      id: edition.id, title: currentEnglishReport.title, label: "Second report of November 2026",
      summary: currentEnglishReport.summary, excerpt: currentEnglishReport.summary,
      monthKey: edition.monthKey, monthLabel: edition.monthLabel,
      dataThrough: edition.automaticDataCutoffAt, editionAt: edition.editionAt,
      publishedAt: edition.publishedAt, status: "archivado", href: currentEnglishReport.href, downloads: [],
    },
    ...catalogue.map(report => ({
      id: report.id, title: report.title, label: report.label,
      summary: report.subtitle, excerpt: report.subtitle,
      monthKey: report.monthKey, monthLabel: report.monthLabel,
      publishedAt: report.publishedAt, dataThrough: report.marketCutoffAt ?? undefined,
      status: "archivado" as const, href: report.href,
      downloads: [
        ...(report.pdfHref ? [{ label: "PDF (Spanish)", href: report.pdfHref }] : []),
        { label: "Markdown (English)", href: report.markdownHref },
      ],
    })),
  ];
  return <ReportsArchive reports={reports} locale="en" />;
}
