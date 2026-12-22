export const products = ["broker", "instrument", "crypto", "property", "private", "other"] as const;
export const jurisdictions = ["es", "eu", "other", "unknown"] as const;
export const dimensions = ["identity", "product", "custody", "conduct", "fit"] as const;
export const states = ["pending", "checked", "discrepancy", "na"] as const;
const serviceOptions = {
  broker: ["unknown", "orders", "advice", "discretionary"],
  instrument: ["unknown", "orders", "advice", "discretionary"],
  crypto: ["unknown", "crypto-service", "direct", "orders", "advice", "discretionary"],
  property: ["unknown", "direct", "pooled"],
  private: ["unknown", "direct", "pooled"],
  other: ["unknown", "direct", "orders", "advice", "discretionary", "crypto-service", "pooled"],
} as const;

export type Product = typeof products[number];
export type Jurisdiction = typeof jurisdictions[number];
export type Dimension = typeof dimensions[number];
export type State = typeof states[number];
export type Service = typeof serviceOptions[Product][number];
export type Locale = "es" | "en";
export type Context = { product: Product | ""; jurisdiction: Jurisdiction | ""; service: Service };

export const initialContext: Context = { product: "", jurisdiction: "", service: "unknown" };

export function servicesFor(product: Context["product"]): readonly Service[] {
  return product ? serviceOptions[product] : ["unknown"];
}

export function selectProduct(context: Context, product: Context["product"]): Context {
  return { ...context, product, service: "unknown" };
}

export function regulatoryContext(context: Context) {
  const eu = context.jurisdiction === "es" || context.jurisdiction === "eu";
  const mifid = eu && ["orders", "advice", "discretionary"].includes(context.service);
  return { mifid, mica: eu && context.service === "crypto-service" };
}

type Check = {
  id: string;
  dimension: Dimension;
  scope?: "jurisdiction" | "product" | "service" | "full";
  applies?: (context: Context) => boolean;
  optionalWhen?: (context: Context) => boolean;
  follow?: string;
  document?: true;
  priority?: true | "confirmed-authorization";
};

const isDirect = ({ service }: Context) => service === "direct";
const catalog = [
  { id: "legal", dimension: "identity", document: true },
  { id: "territory", dimension: "identity", scope: "jurisdiction" },
  { id: "authorization", dimension: "identity", scope: "full", priority: "confirmed-authorization" },
  { id: "register", dimension: "identity", scope: "full", follow: "authorization" },
  { id: "official-warning", dimension: "identity", scope: "full", priority: true },
  { id: "channels", dimension: "identity", follow: "legal" },
  { id: "impersonation", dimension: "identity", priority: true },
  { id: "beneficiary", dimension: "identity", priority: true },
  { id: "mechanism", dimension: "product", scope: "product" },
  { id: "returns", dimension: "product", scope: "product", follow: "mechanism" },
  { id: "contracts", dimension: "product", scope: "product", document: true },
  { id: "fees", dimension: "product", scope: "product", document: true },
  { id: "leverage", dimension: "product", scope: "product", follow: "loss" },
  { id: "loss", dimension: "product", scope: "product" },
  { id: "rights", dimension: "product", scope: "product", follow: "contracts", document: true },
  { id: "instrument-docs", dimension: "product", scope: "product", applies: (c: Context) => c.product === "instrument", document: true },
  { id: "property-title", dimension: "product", scope: "full", applies: (c: Context) => c.product === "property", document: true },
  { id: "private-terms", dimension: "product", scope: "product", applies: (c: Context) => c.product === "private", document: true },
  { id: "ownership", dimension: "custody", scope: "service", document: true },
  { id: "custodian", dimension: "custody", scope: "service", optionalWhen: isDirect, document: true },
  { id: "segregation", dimension: "custody", scope: "full", optionalWhen: isDirect, follow: "custodian" },
  { id: "counterparty", dimension: "custody", scope: "service", follow: "custodian" },
  { id: "exit", dimension: "custody", scope: "product", document: true },
  { id: "penalties", dimension: "custody", scope: "product", follow: "exit" },
  { id: "wallet", dimension: "custody", scope: "service", applies: (c: Context) => c.product === "crypto" },
  { id: "pressure", dimension: "conduct", priority: true },
  { id: "urgency", dimension: "conduct", follow: "pressure" },
  { id: "promises", dimension: "conduct" },
  { id: "referrals", dimension: "conduct", follow: "promises" },
  { id: "conflicts", dimension: "conduct", follow: "referrals", document: true },
  { id: "endorsements", dimension: "conduct", follow: "promises" },
  { id: "credentials", dimension: "conduct", priority: true },
  { id: "remote", dimension: "conduct", priority: true },
  { id: "unlock", dimension: "conduct", priority: true },
  { id: "horizon", dimension: "fit" },
  { id: "liquidity", dimension: "fit" },
  { id: "loss-capacity", dimension: "fit" },
  { id: "concentration", dimension: "fit", follow: "loss-capacity" },
  { id: "understanding", dimension: "fit" },
  { id: "assessment", dimension: "fit", scope: "full", applies: (c: Context) => regulatoryContext(c).mifid, document: true },
] as const satisfies readonly Check[];

export type CheckId = typeof catalog[number]["id"];
export type ApplicableCheck = Omit<Check, "id" | "follow"> & { id: CheckId; follow?: CheckId };
export type Answer = { state: Exclude<State, "pending">; basis?: "independent" };
export type Answers = Partial<Record<CheckId, Answer>>;

export function applicable(context: Context): ApplicableCheck[] {
  if (!context.product || !context.jurisdiction) return [];
  const checks: readonly ApplicableCheck[] = catalog;
  return checks.filter(check => !check.applies || check.applies(context));
}

export function canMarkNA(check: ApplicableCheck, context: Context) {
  return check.optionalWhen?.(context) === true;
}

export function canConfirmMissingAuthorization(context: Context) {
  const { mifid, mica } = regulatoryContext(context);
  return mifid || mica;
}

export function setAnswer(context: Context, previous: Answers, id: CheckId, state: State, basis?: Answer["basis"]): Answers {
  const check = applicable(context).find(item => item.id === id);
  if (!check || (state === "na" && !canMarkNA(check, context))) return previous;
  const next = { ...previous };
  const allowBasis = state === "checked" || (state === "discrepancy" && (id !== "authorization" || canConfirmMissingAuthorization(context)));
  if (state === "pending") delete next[id];
  else next[id] = allowBasis && basis === "independent" ? { state, basis } : { state };
  return next;
}

function meaning(check: ApplicableCheck, context: Context) {
  switch (check.scope) {
    case "jurisdiction": return context.jurisdiction;
    case "product": return context.product;
    case "service": return [context.product, context.service].join("/");
    case "full": return [context.product, context.jurisdiction, context.service].join("/");
    default: return "";
  }
}

export function retainApplicable(before: Context, after: Context, answers: Answers): Answers {
  return Object.fromEntries(applicable(after).flatMap(check => {
    const answer = answers[check.id];
    if (!answer || meaning(check, before) !== meaning(check, after)) return [];
    if (answer.state === "na" && !canMarkNA(check, after)) return [];
    return [[check.id, answer]];
  }));
}

export function review(context: Context, answers: Answers) {
  const total = { pending: 0, checked: 0, discrepancy: 0, na: 0 };
  const byDimension = Object.fromEntries(dimensions.map(d => [d, { ...total }])) as Record<Dimension, Record<State, number>>;
  const urgent: CheckId[] = [];
  const differences: CheckId[] = [];
  const documents: CheckId[] = [];
  const pending: CheckId[] = [];
  const fit: CheckId[] = [];
  const rows = applicable(context).map(check => {
    const answer = answers[check.id];
    const state: State = answer?.state === "na" && !canMarkNA(check, context) ? "pending" : answer?.state ?? "pending";
    total[state]++;
    byDimension[check.dimension][state]++;
    if (state === "discrepancy") {
      const critical = check.priority === true || (
        check.priority === "confirmed-authorization" && canConfirmMissingAuthorization(context) && answer?.basis === "independent"
      );
      (critical ? urgent : differences).push(check.id);
    }
    if (state === "pending") pending.push(check.id);
    if (check.document && (state === "pending" || state === "discrepancy")) documents.push(check.id);
    if (check.dimension === "fit" && (state === "pending" || state === "discrepancy")) fit.push(check.id);
    const validBasis = check.id !== "authorization" || state !== "discrepancy" || canConfirmMissingAuthorization(context);
    return { check, state, basis: validBasis ? answer?.basis : undefined };
  });
  return { rows, total, byDimension, urgent, differences, documents, pending, fit };
}
