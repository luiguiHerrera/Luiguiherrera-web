import type { MetadataRoute } from "next";
import { tomDecayEditorial } from "@/lib/research/tom-decay/editorial";
import englishArchive from "@/lib/reports/english-archive-catalogue.json";
import { absoluteUrl, indexableRoutePaths, languageAlternates } from "@/lib/seo/site";
import { decemberEnglishEdition, firstDecember2026Report } from "@/lib/reports/first-december-2026";
import { secondDecemberEnglishEdition, secondDecember2026Report } from "@/lib/reports/second-december-2026";
import { marketReports, reportHref } from "@/lib/reports/market-reports";

const highPriority = new Set(["/dashboard", "/analisisyperpectivas", "/en/weekly-report", "/simuladordedecisiones", "/metodologia", "/analisiscuantitativo", "/fragilidad-de-portafolio"]);
const educationalTools = new Set(["/presupuesto", "/deudas", "/diagnostico", "/protege-tu-dinero"]);

export default function sitemap(): MetadataRoute.Sitemap {
  function alternates(pathname: string) {
    const languages = languageAlternates(pathname);
    return languages ? { alternates: { languages } } : {};
  }
  const mainRoutes = indexableRoutePaths.map((pathname) => {
    const routeAlternates = languageAlternates(pathname);
    const spanishPath = routeAlternates
      ? new URL(routeAlternates.es).pathname
      : pathname;
    const priority = pathname === "/" || pathname === "/en" ? 1 : highPriority.has(spanishPath) ? 0.9 : spanishPath === "/legal" ? 0.3 : educationalTools.has(spanishPath) ? 0.8 : 0.7;
    return {
      url: absoluteUrl(pathname),
      ...(spanishPath === tomDecayEditorial.es.pathname ? { lastModified: new Date(tomDecayEditorial.es.modifiedAt) } : {}),
      changeFrequency: highPriority.has(spanishPath) ? "weekly" as const : "monthly" as const,
      priority,
      ...(routeAlternates ? { alternates: { languages: routeAlternates } } : {}),
    };
  });

  const reportRoutes = marketReports.filter(report => report.publishedAt).map((report) => ({
    url: absoluteUrl(reportHref(report)),
    ...(report.modifiedAt ? { lastModified: new Date(report.modifiedAt) } : {}),
    ...alternates(reportHref(report)),
    changeFrequency: "monthly" as const,
    priority: report.status === "actual" ? 0.85 : 0.65,
  }));

  const englishEditions = [
    ...englishArchive,
    ...[
      { report: firstDecember2026Report, href: decemberEnglishEdition.href },
      { report: secondDecember2026Report, href: secondDecemberEnglishEdition.href },
    ].filter(({ report }) => report.publishedAt).map(({ report, href }) => ({ href, modifiedAt: report.modifiedAt })),
  ];
  const englishReportRoutes = englishEditions.map(report => ({
    url: absoluteUrl(report.href),
    lastModified: new Date(report.modifiedAt),
    changeFrequency: "monthly" as const,
    priority: 0.65,
    ...alternates(report.href),
  }));

  return [...mainRoutes, ...reportRoutes, ...englishReportRoutes];
}
