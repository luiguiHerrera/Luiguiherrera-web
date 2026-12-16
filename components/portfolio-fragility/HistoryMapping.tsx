import type { InstrumentIdentity } from "@/lib/portfolio-fragility/broker-types";

export const nominalSelection = "__NOMINAL__"; // Asset IDs must start with an alphanumeric character.
export function positionIdentity(asset: string, identities: readonly InstrumentIdentity[]) {
  const candidates = identities.filter(i=>[i.ticker,i.conid && "IBKR."+i.conid,i.isin && i.isin+"."+i.currency,i.exchange && [i.ticker,i.exchange,i.currency].join(".")].includes(asset));
  return candidates.length===1 ? candidates[0] : undefined;
}
