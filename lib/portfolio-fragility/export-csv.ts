import { OBSERVED_METRICS_VERSION } from "./observed-metrics.ts";

export const PFL_METHOD_VERSION = "pfl-methodology/0.1.0";
export const CONFORMANCE_SHA256 = "258ed43a62d88b1f568c0a8bafdbe9f2cc7e7a737a82b8f264bb9a5fa9cb42f6";
export const CANDIDATE_SHA256 = "7688d3fa63fb0b81503c0a8c3cdc3bb92858268d50e4c5f6c0a996b7eefcc9ec";

export type Cell = string | number | null;
export type ExportValue = Cell | boolean | object;
export type ExportContext = {
  module: string;
  nature: "SYNTHETIC" | "USER_LOCAL" | "WEIGHTS_ONLY" | "PUBLIC_PROVIDER" | "PUBLIC_AND_USER_LOCAL";
  portfolioNature?: "SYNTHETIC" | "WEIGHTS_ONLY" | "USER_LOCAL";
  hypothetical?: boolean;
  analysisDate?: string | null;
  historyOrigin?: string;
  seriesEvidence?: ExportValue;
  currency?: string | null;
  basis?: string | null;
  frequency?: ExportValue;
  calendar?: ExportValue;
  estimation?: ExportValue;
  trajectory?: ExportValue;
  provenance?: ExportValue;
  composition?: ExportValue;
  valuation?: ExportValue;
  stress?: ExportValue;
  experiment?: ExportValue;
  replay?: ExportValue;
  limitations?: ExportValue;
};

export function csvField(value: Cell) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function contextCell(value?: ExportValue): Cell {
  if (value == null) return null;
  return typeof value === "string" || typeof value === "number" ? value : JSON.stringify(value);
}

export function contextualCsv(name: string, columns: readonly string[], rows: readonly (readonly Cell[])[], total: readonly Cell[] | undefined, context: ExportContext, generatedAt: string) {
  const metadata: Record<string, Cell> = {
    pfl_row_type: null,
    pfl_data_nature: context.nature,
    pfl_module: context.module,
    pfl_table: name,
    pfl_generated_utc: generatedAt,
    pfl_methodology: PFL_METHOD_VERSION,
    pfl_candidate_version: OBSERVED_METRICS_VERSION,
    pfl_candidate_status: "CANDIDATE",
    pfl_candidate_sha256: CANDIDATE_SHA256,
    pfl_conformance_sha256: CONFORMANCE_SHA256,
    pfl_analysis_date: context.analysisDate ?? null,
    pfl_history_origin: context.historyOrigin ?? null,
    pfl_series_evidence: contextCell(context.seriesEvidence),
    pfl_result_nature: context.hypothetical ? "HYPOTHETICAL" : "DESCRIPTIVE",
    pfl_currency: context.currency ?? null,
    pfl_return_basis: context.basis ?? null,
    pfl_frequency: contextCell(context.frequency),
    pfl_calendar: contextCell(context.calendar),
    pfl_estimation: contextCell(context.estimation),
    pfl_trajectory: contextCell(context.trajectory),
    pfl_provenance: contextCell(context.provenance),
    pfl_composition: contextCell(context.composition),
    pfl_valuation: contextCell(context.valuation),
    pfl_stress: contextCell(context.stress),
    pfl_experiment: contextCell(context.experiment),
    pfl_replay: contextCell(context.replay),
    pfl_limitations: contextCell(context.limitations),
    pfl_portfolio_nature: context.portfolioNature ?? (context.nature === "WEIGHTS_ONLY" ? "WEIGHTS_ONLY" : null),
  };
  const contextual = Object.values(metadata).slice(1).map(csvField).join(",");
  const row = (cells: readonly Cell[], kind: string) => cells.map(csvField).join(",") + "," + csvField(kind) + "," + contextual;
  const lines = [[...columns, ...Object.keys(metadata)].map(csvField).join(","), ...rows.map(cells => row(cells, "DATA"))];
  if (total) lines.push(row(total, "TOTAL"));
  if (!rows.length && !total) lines.push(row(columns.map(() => null), "METADATA"));
  return {
    filename: name + (context.nature === "SYNTHETIC" ? "-SYNTHETIC" : "") + ".csv",
    content: lines.join("\r\n"),
  };
}
