import { SecondDecemberCalendar } from "./SecondDecemberCalendar";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DecemberReportInteractions } from "./DecemberReportInteractions";
import "./december-report.css";
import "./second-december-calendar.css";

export async function SecondDecemberReportEdition({ language }: { language: "es" | "en" }) {
  const filename = language === "es" ? "es.html" : "en.html";
  const article = await readFile(path.join(process.cwd(), "lib/reports/editions/second-december-2026", filename), "utf8");

  return <div className="december-report" id="december-report-edition">
    {/* Frozen, reviewed editorial markup bundled with the report. */}
    <div dangerouslySetInnerHTML={{ __html: article }} />
    <p className="chart-data-download"><a download href="/reports/segundo-informe-diciembre-2026-chart-data.json">
      {language === "es" ? "Descargar datos de los gráficos (JSON)" : "Download chart data (JSON)"}
    </a>{" · "}<a href={language === "es" ? "/reports/segundo-informe-diciembre-2026.pdf" : "/reports/second-december-2026.pdf"} download>PDF</a></p>
    <DecemberReportInteractions />
    <SecondDecemberCalendar />
  </div>;
}
