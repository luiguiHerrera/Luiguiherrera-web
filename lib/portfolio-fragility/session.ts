import { isIsoDate, type HistoryObservation, type ReplayWindowId } from "./engine.ts";
import { previewPortfolio, sameDraft, type PortfolioDraft, type PortfolioPreview, type InputIssue } from "./holdings-input.ts";
import type { HistoryIssue } from "./demo-data.ts";

import type { LocalReceipt } from "./history-admission.ts";

import type { HistoryRegistryEntry } from "./history-registry.ts";

export type HistoryDataset = {
  rows: HistoryObservation[]; kind: "demo" | "local"; name: string; receipt?: LocalReceipt;
  registry?: readonly HistoryRegistryEntry[];
  sourceGeneration?: number;
  byteLength?: number;
  limitationsByAsset?: Record<string, string[]>;
};
export type Scenario = { shocks: Record<string, string>; multiplier: number; positionMultipliers?: Record<string, string>; lambda: number; applied: boolean };
type Experiment = { operation: "remove" | "change"; selected: string; target: number };
export type Session = {
  draft: PortfolioDraft; preview: PortfolioPreview | null; issues: InputIssue[];
  committed: PortfolioPreview | null; portfolioSource: "local" | "demo";
  importedHistory: HistoryDataset | null; demoHistory: HistoryObservation[]; historyKind: "none" | "local" | "demo"; historyNotice: "retained" | "detached" | "cleared" | "loaded" | "storedPersonal" | null;
  importRequest: number; loading: boolean; importError: HistoryIssue | null;
  scenarioDraft: Scenario; scenario: Scenario;
  episode: ReplayWindowId | ""; requestedEpisode: ReplayWindowId | null;
  experiment: Experiment; appliedExperiment: Experiment | null;
};
export function neutralScenario(): Scenario { return { shocks: {}, multiplier: 1, lambda: 0, applied: false }; }
export function initialSession(locale: "es" | "en", blank = false): Session {
  return {
    draft: { text: blank ? "" : "SPY 60\nQQQ 25\nTLT 15", numberFormat: locale === "es" ? "comma" : "dot", unit: "percentages" },
    preview: null, issues: [], committed: null, portfolioSource: "local", importedHistory: null, demoHistory: [], historyKind: "none", historyNotice: null,
    importRequest: 0, loading: false, importError: null, scenario: neutralScenario(), scenarioDraft: neutralScenario(),
    episode: "", requestedEpisode: null, experiment: { operation: "change", selected: "", target: 0 }, appliedExperiment: null,
  };
}
export type SessionAction =
  | { type: "draft"; draft: PortfolioDraft } | { type: "preview" } | { type: "commit" }
  | { type: "preview-snapshot"; preview: PortfolioPreview } | { type: "clear-preview" }
  | { type: "demo"; history: HistoryObservation[] }
  | { type: "import-start"; request?: number } | { type: "import-success"; request: number; dataset: HistoryDataset }
  | { type: "import-failure"; request: number; issue?: HistoryIssue } | { type: "clear-history" } | { type: "cancel-import" }
  | { type: "end-session"; locale: "es" | "en" }
  | { type: "scenario-draft"; scenario: Scenario } | { type: "apply-scenario" }
  | { type: "episode"; episode: ReplayWindowId | "" } | { type: "run-replay" }
  | { type: "experiment"; experiment: Experiment }
  | { type: "apply-experiment" } | { type: "reset-experiment" };

export function activeHistory(state: Session): HistoryObservation[] {
  return state.historyKind === "demo" && state.portfolioSource === "demo" ? state.demoHistory : state.historyKind === "local" ? state.importedHistory?.rows ?? [] : [];
}
export function hasUnanalyzedChanges(state: Session) {
  return !!state.committed && (!sameDraft(state.draft, state.committed.draft) || state.portfolioSource === "demo");
}
function experimentFor(portfolio: PortfolioPreview | null, preferred = ""): Experiment {
  const positive = portfolio?.rows.filter((row) => row.normalized > 0) ?? [];
  const position = positive.find((row) => row.assetId === preferred) ?? positive[0];
  return { operation: "change", selected: position?.assetId ?? "", target: (position?.normalized ?? 0) * 100 };
}
export function scenarioValues(scenario: Scenario, ids: string[]) {
  const shocks: number[] = [];
  for (const id of ids) {
    const text = scenario.shocks[id] ?? "0";
    // Scenario fields use explicitly labelled dot decimals independently of holdings format.
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
    const value = Number(text) / 100;
    if (!Number.isFinite(value) || value < -1) return null;
    shocks.push(value);
  }
  return shocks;
}
export function scenarioMultipliers(scenario: Scenario, ids: string[]) {
  const values = ids.map(id => {
    const input = scenario.positionMultipliers?.[id] ?? "";
    return !input ? scenario.multiplier : /^\d+(?:\.\d+)?$/.test(input) ? Number(input) : NaN;
  });
  return values.every(value => Number.isFinite(value) && value >= 0 && value <= 3) ? values : null;
}
export function sessionReducer(state: Session, action: SessionAction): Session {
  switch (action.type) {
    case "draft": return { ...state, draft: action.draft, preview: null, issues: [] };
    case "preview-snapshot": return { ...state, draft: action.preview.draft, preview: action.preview, issues: [] };
    case "clear-preview": return state.preview ? { ...state, preview: null, issues: [] } : state;
    case "preview": {
      const result = previewPortfolio(state.draft);
      return { ...state, preview: result.ok ? result.preview : null, issues: result.ok ? [] : result.issues };
    }
    case "commit": {
      if (!state.preview || !sameDraft(state.preview.draft, state.draft)) return state;
      const ids = state.preview.holdings.filter((h) => h.rawWeight > 0).map((h) => h.assetId);
      const oldIds = state.committed?.holdings.filter((h) => h.rawWeight > 0).map((h) => h.assetId) ?? [];
      const sameIds = ids.length === oldIds.length && ids.every((id) => oldIds.includes(id));
      return { ...state, committed: state.preview, portfolioSource: "local", importRequest: state.importRequest + 1, loading: false,
        historyKind: state.importedHistory ? "local" : "none", importError: null,
        historyNotice: state.importedHistory ? "retained" : state.historyKind === "demo" ? "detached" : null,
        scenario: sameIds && state.portfolioSource === "local" ? state.scenario : neutralScenario(),
        scenarioDraft: sameIds && state.portfolioSource === "local" ? state.scenarioDraft : neutralScenario(),
        experiment: experimentFor(state.preview, state.experiment.selected), appliedExperiment: null, requestedEpisode: null };
    }
    case "demo": {
      const result = previewPortfolio({ text: "SPY 35\nQQQ 35\nTLT 20\nGLD 10", numberFormat: "dot", unit: "percentages" });
      if (!result.ok) return state;
      return { ...state, committed: result.preview, portfolioSource: "demo", demoHistory: action.history, historyKind: "demo",
        historyNotice: null, preview: null, issues: [], loading: false, importError: null, importRequest: state.importRequest + 1,
        scenario: neutralScenario(), scenarioDraft: neutralScenario(), requestedEpisode: null, episode: "", experiment: experimentFor(result.preview), appliedExperiment: null };
    }
    case "import-start": return { ...state, importRequest: action.request ?? state.importRequest + 1, loading: true, importError: null };
    case "import-success": return action.request === state.importRequest && state.loading ? { ...state, importedHistory: action.dataset,
      historyKind: state.portfolioSource === "demo" ? state.historyKind : "local",
      historyNotice: state.portfolioSource === "demo" ? "storedPersonal" : "loaded",
      loading: false, importError: null, requestedEpisode: null } : state;
    case "import-failure": return action.request === state.importRequest && state.loading ? { ...state, loading: false, importError: action.issue ?? { code: "read" } } : state;
    case "cancel-import": return { ...state, loading: false, importError: null, importRequest: state.importRequest + 1 };
    case "clear-history": return { ...state, importedHistory: state.historyKind === "local" ? null : state.importedHistory, demoHistory: state.historyKind === "demo" ? [] : state.demoHistory, historyKind: "none", historyNotice: "cleared", loading: false, importError: null, importRequest: state.importRequest + 1, requestedEpisode: null };
    case "end-session": return { ...initialSession(action.locale, true), importRequest: state.importRequest + 1 };
    case "scenario-draft": return { ...state, scenarioDraft: action.scenario };
    case "apply-scenario": {
      const ids = state.committed?.holdings.filter((h) => h.rawWeight > 0).map((h) => h.assetId) ?? [];
      return scenarioValues(state.scenarioDraft, ids) && scenarioMultipliers(state.scenarioDraft, ids)
        ? { ...state, scenario: { ...state.scenarioDraft, shocks: { ...state.scenarioDraft.shocks }, positionMultipliers: { ...state.scenarioDraft.positionMultipliers }, applied: true } }
        : state;
    }
    case "episode": return { ...state, episode: action.episode, requestedEpisode: null };
    case "run-replay": return state.episode ? { ...state, requestedEpisode: state.episode } : state;
    case "experiment": {
      const next = action.experiment;
      return { ...state, experiment: next.selected === state.experiment.selected ? next
        : { ...experimentFor(state.committed, next.selected), operation: next.operation } };
    }
    case "apply-experiment": return state.committed ? { ...state, appliedExperiment: { ...state.experiment } } : state;
    case "reset-experiment": return { ...state, experiment: experimentFor(state.committed, state.experiment.selected), appliedExperiment: null };
  }
}

// Validate a replacement before touching the last loaded dataset. This is not a new import wizard.
export function validateHistoryReplacement(rows: HistoryObservation[]) {
  if (!rows.length) throw new Error("Empty history");
  const metadata = new Map<string, string>();
  const dates = new Map<string, string>();
  for (const row of rows) {
    if (!row.assetId || !/^[A-Z]{3}$/.test(row.currency) || !["TOTAL_RETURN", "PRICE_RETURN_SPLIT_ADJUSTED", "UNADJUSTED_PRICE"].includes(row.returnBasis)) throw new Error("Invalid history metadata");
    if (!isIsoDate(row.date) || !Number.isFinite(row.value) || row.value <= 0 || row.date <= (dates.get(row.assetId) ?? "") ||
      (row.inceptionDate && (!isIsoDate(row.inceptionDate) || row.inceptionDate > row.date))) throw new Error("Malformed history");
    dates.set(row.assetId, row.date);
    const signature = JSON.stringify([row.currency, row.returnBasis, row.source, row.provenance, row.inceptionDate, row.frequency, row.calendar, row.closedDates]);
    if (metadata.has(row.assetId) && metadata.get(row.assetId) !== signature) throw new Error("Inconsistent series metadata");
    metadata.set(row.assetId, signature);
  }
}
