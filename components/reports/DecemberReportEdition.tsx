import { readFile } from "node:fs/promises";
import path from "node:path";
import { DecemberReportInteractions } from "./DecemberReportInteractions";
import "./december-report.css";

export async function DecemberReportEdition({ language }: { language: "es" | "en" }) {
  const filename = language === "es" ? "es.html" : "en.html";
  const article = await readFile(path.join(process.cwd(), "lib/reports/editions/december-2026", filename), "utf8");

  return <div className="december-report" id="december-report-edition">
    {/* Frozen, reviewed editorial markup bundled with the report. */}
    <div dangerouslySetInnerHTML={{ __html: article }} />
    <p className="chart-data-download"><a download href="/reports/primer-informe-diciembre-2026-chart-data.json">
      {language === "es" ? "Descargar datos de los gráficos (JSON)" : "Download chart data (JSON)"}
    </a>{" · "}<a download href={language === "es" ? "/reports/primer-informe-diciembre-2026.pdf" : "/reports/first-december-2026.pdf"}>PDF</a></p>
    <DecemberReportInteractions />
  </div>;
}
