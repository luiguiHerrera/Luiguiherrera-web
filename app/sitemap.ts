import type { MetadataRoute } from "next";
import { tomDecayEditorial } from "@/lib/research/tom-decay/editorial";
import englishArchive from "@/lib/reports/english-archive-catalogue.json";
import { absoluteUrl, indexableRoutePaths, languageAlternates } from "@/lib/seo/site";
import { marketReports, reportHref } from "@/lib/reports/market-reports";

const highPriority = new Set(["/dashboard", "/analisisyperpectivas", "/en/weekly-report", "/simuladordedecisiones", "/metodologia", "/analisiscuantitativo", "/fragilidad-de-portafolio"]);
const educationalTools = new Set(["/presupuesto", "/deudas", "/diagnostico", "/protege-tu-dinero"]);

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const mainRoutes = indexableRoutePaths.map((pathname) => {
    const routeAlternates = languageAlternates(pathname);
    const spanishPath = routeAlternates
      ? new URL(routeAlternates.es).pathname
      : pathname;
    const priority = pathname === "/" || pathname === "/en" ? 1 : highPriority.has(spanishPath) ? 0.9 : spanishPath === "/legal" ? 0.3 : educationalTools.has(spanishPath) ? 0.8 : 0.7;
    return {
      url: absoluteUrl(pathname),
      lastModified: spanishPath === tomDecayEditorial.es.pathname ? new Date(tomDecayEditorial.es.modifiedAt) : lastModified,
      changeFrequency: highPriority.has(spanishPath) ? "weekly" as const : "monthly" as const,
      priority,
      ...(routeAlternates ? { alternates: { languages: routeAlternates } } : {}),
    };
  });

  const reportRoutes = marketReports.map((report) => ({
    url: absoluteUrl(reportHref(report)),
    lastModified,
    changeFrequency: "monthly" as const,
    priority: report.status === "actual" ? 0.85 : 0.65,
  }));

  const englishReportRoutes = englishArchive.map(report => ({
    url: absoluteUrl(report.href),
    lastModified: new Date(report.modifiedAt),
    changeFrequency: "monthly" as const,
    priority: 0.65,
    alternates: { languages: { en: absoluteUrl(report.href), es: absoluteUrl(report.spanishHref) } },
  }));

  return [...mainRoutes, ...reportRoutes, ...englishReportRoutes];
}
