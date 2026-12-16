import rankings from "./rankings.json";

export type CashProtocol = keyof typeof rankings;
export const protocols: CashProtocol[] = ["zero_cash", "bil_cash"];

// The snapshot follows the published rank_sharpe order for each cash protocol.
export function sharpeLeaders(protocol: CashProtocol) {
  const rows = rankings[protocol];
  return {
    td3: rows.find(row => row.id.startsWith("V"))!,
    rule: rows.find(row => !row.id.startsWith("V"))!,
  };
}
