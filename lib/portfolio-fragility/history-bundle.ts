import { HistoryImportError, parseHistoryCsv } from "./demo-data.ts";

export const HISTORY_BUNDLE_FORMAT = "pfl-web-history-bundle/0.1";

export function parseLocalHistoryBundle(input: string) {
  let bundle: unknown;
  try { bundle = JSON.parse(input); }
  catch { throw new HistoryImportError("The local history bundle is not valid JSON.", {code:"header"}); }
  if (typeof bundle !== "object" || !bundle || !("format" in bundle) || bundle.format !== HISTORY_BUNDLE_FORMAT ||
      !("csv" in bundle) || typeof bundle.csv !== "string") {
    throw new HistoryImportError("The local history bundle does not match the supported version.", {code:"header"});
  }
  return parseHistoryCsv(bundle.csv);
}
