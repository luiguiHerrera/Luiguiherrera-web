import type { HistoryObservation } from "./engine.ts";
import { sharedHistoryHorizon } from "./history-registry.ts";
import { addNominalCash } from "./nominal-cash.ts";

/** Offer an explicit common horizon using the observed instruments. Consented nominal
 * cash follows the admitted valuation grid and cannot determine the horizon itself. */
export function offerPortfolioHorizon(rows:readonly HistoryObservation[], ids:readonly string[], nominalCurrency?:string) {
  const cash="CASH."+nominalCurrency;
  const observed=nominalCurrency ? ids.filter(asset=>asset!==cash) : ids;
  const proposal=sharedHistoryHorizon(rows,observed);
  if (!proposal || !nominalCurrency || proposal.mismatchedInside) return proposal;
  const withCash=addNominalCash(proposal.rows,observed,cash,nominalCurrency,true);
  return withCash.some(row=>row.assetId===cash) ? {...proposal,rows:withCash} : null;
}

/** Replay has its own approved endpoints. A prior statistical-horizon selection must
 * never shorten them. Derive only the nominal cash grid inside the requested episode,
 * leaving inception metadata and the original noncash observations available to replay. */
export function replayWithNominalCash(rows:HistoryObservation[], ids:readonly string[],
  window:{start:string;end:string}, currency:string) {
  const cash="CASH."+currency;
  if (rows.some(row=>row.assetId===cash)) return rows;
  const inside=rows.filter(row=>row.date>=window.start && row.date<=window.end);
  const clipped=new Map<readonly string[],string[]>();
  const scoped=inside.map(row=>{
    if (!row.closedDates?.length) return row;
    let closures=clipped.get(row.closedDates);
    if (!closures) {
      closures=row.closedDates.filter(day=>day>=window.start && day<=window.end);
      clipped.set(row.closedDates,closures);
    }
    return {...row,closedDates:closures};
  });
  const result=addNominalCash(scoped,ids.filter(asset=>asset!==cash),cash,currency,true);
  return [...rows,...result.filter(row=>row.assetId===cash)];
}
