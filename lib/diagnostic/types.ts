export type DiagnosticMode = "quick" | "complete";
export const diagnosticMinutes = { quick: "20–30", complete: "40–60" } as const;
export type DiagnosticLocale = "es" | "en";

export type DiagnosticScoreKey =
  | "incomeStability"
  | "surplusCashFlow"
  | "expensiveDebtControl"
  | "goalClarity"
  | "financialCapacity"
  | "liquidityStrength"
  | "timeHorizon"
  | "emotionalTolerance"
  | "patience"
  | "fomoSensitivity"
  | "euphoriaRisk"
  | "knowledgeValidated"
  | "experienceReal"
  | "expectationRealism"
  | "consistency"
  | "productComplexity"
  | "overconfidence"
  | "calibration";

export type DiagnosticScores = Record<DiagnosticScoreKey, number>;

export type DiagnosticBlock =
  | "setup"
  | "financial"
  | "pressure"
  | "expectations"
  | "knowledge"
  | "experience"
  | "bias"
  | "products";

export type DiagnosticProduct =
  | "cash"
  | "bonds"
  | "indexFunds"
  | "individualStocks"
  | "sectorEtfs"
  | "crypto"
  | "options"
  | "leverage"
  | "shortSelling";

export type DiagnosticFlag =
  | "income_fragility"
  | "low_surplus"
  | "expensive_debt"
  | "low_emergency_fund"
  | "unclear_horizon"
  | "liquidity_fragility"
  | "near_cash_need"
  | "capital_concentration"
  | "declared_high_tolerance"
  | "pressure_low_tolerance"
  | "panic_sell"
  | "fomo_entry"
  | "social_pressure"
  | "overconfidence"
  | "euphoria_sizing"
  | "knowledge_gap_basic"
  | "knowledge_gap_complex"
  | "claims_knowledge"
  | "humble_uncertainty"
  | "unrealistic_expectations"
  | "loss_recovery_bias"
  | "complex_products_selected"
  | "product_mismatch"
  | "no_written_process"
  | "concentration_bias";

export type LocalizedText = Record<DiagnosticLocale, string>;

export type DiagnosticOption = {
  id: string;
  label: LocalizedText;
  detail?: LocalizedText;
  scores?: Partial<DiagnosticScores>;
  flags?: DiagnosticFlag[];
  products?: DiagnosticProduct[];
};

export type DiagnosticQuestion = {
  id: string;
  block: DiagnosticBlock;
  prompt: LocalizedText;
  helper: LocalizedText;
  mode: DiagnosticMode[];
  multi?: boolean;
  adaptiveFor?: DiagnosticProduct[];
  options: DiagnosticOption[];
};

export type DiagnosticAnswers = Record<string, string | string[]>;

export const DIAGNOSTIC_PROFILES = [
  "Preservación",
  "Equilibrio prudente",
  "Crecimiento moderado",
  "Crecimiento dinámico",
  "Riesgo especulativo",
] as const;

export type DiagnosticProfile = typeof DIAGNOSTIC_PROFILES[number];

export const DIAGNOSTIC_PROFILE_LABELS: Record<DiagnosticProfile, LocalizedText> = {
  "Preservación": { es: "Preservación", en: "Preservation" },
  "Equilibrio prudente": { es: "Equilibrio prudente", en: "Prudent balance" },
  "Crecimiento moderado": { es: "Crecimiento moderado", en: "Moderate growth" },
  "Crecimiento dinámico": { es: "Crecimiento dinámico", en: "Dynamic growth" },
  "Riesgo especulativo": { es: "Riesgo especulativo", en: "Speculative risk" },
};

export type ComplexityBand = "Básica" | "Intermedia" | "Alta" | "Compleja";

export type PaiDimension = "producir" | "administrar" | "invertir";

export type PaiStage = "orden" | "preparacion" | "expansion";

export type ReadinessLight = "red" | "yellow" | "green";

export type PaiMainWeakness =
  | "liquidity"
  | "expensive_debt"
  | "income_fragility"
  | "low_surplus"
  | "low_emergency_fund"
  | "unclear_horizon"
  | "unrealistic_expectations"
  | "low_product_understanding"
  | "impulsivity"
  | "concentration"
  | "none";

export type PaiReadiness = {
  stage: PaiStage;
  light: ReadinessLight;
  producirScore: number;
  administrarScore: number;
  invertirScore: number;
  invertirRawScore: number;
  investingCappedByBase: boolean;
  baseLimitNote: string | null;
  weakestArea: PaiDimension;
  mainWeakness: PaiMainWeakness;
  nextEducationalStep: string;
};

export type DiagnosticResult = {
  mode: DiagnosticMode;
  declaredProfile: DiagnosticProfile;
  declaredLoss: string;
  declaredToleranceScore: number;
  pressureProfile: DiagnosticProfile;
  pressureScore: number;
  pressureRelation: "lower" | "equal" | "higher";
  constraints: DiagnosticConstraint[];
  productChecks: DiagnosticProductCheck[];
  methodologyNote: string;
  experience: { label: string; note: string; score: number };
  summary: string;
  pressureSummary: string;
  expectationTensions: string[];
  lossCapacity: {
    label: string;
    note: string;
    score: number;
  };
  knowledge: {
    label: string;
    note: string;
    score: number;
  };
  complexity: {
    band: ComplexityBand;
    note: string;
    score: number;
  };
  alerts: string[];
  flags: DiagnosticFlag[];
  route: {
    href: string;
    label: string;
    note: string;
  };
  scores: DiagnosticScores;
  selectedProducts: DiagnosticProduct[];
  paiReadiness: PaiReadiness;
  disclaimer: string;
};

export type DiagnosticConstraint = {
  id: string;
  scope: "general" | "capital" | "product" | "learning";
  severity: "attention" | "priority";
  label: string;
  note: string;
  sources: string[];
};

export type DiagnosticProductCheck = {
  product: DiagnosticProduct;
  label: string;
  complexity: number;
  understanding: "supported" | "gap" | "uncertain" | "not_assessed";
  questionId?: string;
  response?: string;
  note: string;
};
