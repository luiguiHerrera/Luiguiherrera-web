export const R1_REGISTRY = 'b42ff24463e798a1c8c6427ccd054c9d08225ce4c0dd49e96db52d4ed1c4e380';
export const COINBASE_CONTRACT = 'd3e88a92d685aa670f903d3974a45779e945b893b44d043db76553551b6538da';
export const R1_PROFILE = 'pfl-yahoo-adjusted-source/1.0.0';
export const R1_BASIS = 'YAHOO_ADJUSTED_RETURN_LEVEL';
export const COINBASE_PROFILE = 'pfl-coinbase-source/1.0.0';
export const CATALOG_REVISION = '2026-12-01';
type Gate = 'SOURCE_INSPECTION_ONLY' | 'CALENDAR_AND_LICENSE_BLOCKED' | 'CASH_ASSUMPTION_REQUIRED';
export type CatalogSeries = {
  ticker:string; id:string; isin:string; mic:string; shareClass:string; currency:string; source:string; basis:string;
  calendar:string; profile:string; digest:string | null; first:string | null; last:string | null; gate:Gate;
};
function etf(ticker:string, isin:string, mic:string, shareClass:string, legacyId=isin): CatalogSeries {
  return {ticker, isin, id:'PFL:US:' + legacyId, mic, shareClass, currency:'USD', source:'Yahoo Finance', basis:R1_BASIS,
    calendar:mic + ' · America/New_York', profile:R1_PROFILE, digest:R1_REGISTRY, first:'2023-12-28', last:'2026-01-30', gate:'SOURCE_INSPECTION_ONLY'};
}
function spot(ticker:string): CatalogSeries {
  return {ticker, id:'CRYPTO:COINBASE:' + ticker + '-USD', isin:'', mic:'COINBASE', shareClass:'SPOT',
    currency:'USD', source:'Coinbase Exchange', basis:'PRICE_ONLY', calendar:'24_7_UTC_DAILY', profile:COINBASE_PROFILE,
    digest:COINBASE_CONTRACT, first:null,last:null,gate:'CALENDAR_AND_LICENSE_BLOCKED'};
}
export const HISTORY_CATALOG:readonly CatalogSeries[] = [
  etf('SPY','US78462F1030','ARCX','Trust units'), etf('QQQ','US46090E1038','XNAS','Series 1 ETF shares'),
  etf('TLT','US4642874329','XNAS','ETF shares'), etf('GLD','US78463V1070','ARCX','SPDR Gold Shares'),
  etf('EWJ','US46434G8226','ARCX','ETF shares','US4642868487'), etf('FXI','US4642871846','ARCX','ETF shares'),
  spot('BTC'), spot('ETH'),
  {ticker:'CASH',id:'CASH.<CCY>',isin:'',mic:'',shareClass:'NOMINAL',currency:'',source:'MODEL',basis:'UNREMUNERATED_NOMINAL_CASH',
    calendar:'ACTIVE_ELIGIBLE_GRID',profile:'DECLARED_ASSUMPTION',digest:null,first:null,last:null,gate:'CASH_ASSUMPTION_REQUIRED'},
];
export interface CatalogMatchInput {
  provider?:string; providerId?:string; conid?:string; isin?:string; ticker?:string; exchange?:string;
  currency?:string; assetClass?:string; multiplier?:string;
}
function venue(text:string) {
  const values:Record<string,string> = {'NYSE ARCA':'ARCX','ARCA':'ARCX','NASDAQ':'XNAS'};
  return values[text] ?? text;
}
/** Identifies a reviewed listing only. Never admits prices, aliases securities or equates an IBKR ConID to a source ID. */
export function matchCatalogIdentity(input:CatalogMatchInput) {
  const ticker = (input.ticker ?? '').toUpperCase().trim();
  const isin = (input.isin ?? '').toUpperCase().trim();
  const exchange = venue((input.exchange ?? '').toUpperCase().trim());
  const currency = (input.currency ?? '').toUpperCase().trim();
  const assetClass = (input.assetClass ?? '').toUpperCase().trim();
  if (input.multiplier?.trim() && Number(input.multiplier) !== 1) return null;
  if (assetClass && !['ETF','STK','STOCK','STOCKS','EQUITY','FUND','CRYPTO','CRYPTOCURRENCY','SPOT'].includes(assetClass)) return null;
  const provider = (input.provider ?? '').toUpperCase().trim();
  const byId = HISTORY_CATALOG.find(row => row.id === input.providerId &&
    (provider === 'PFL' || (provider === 'COINBASE' && row.source === 'Coinbase Exchange')));
  const byIsin = isin && HISTORY_CATALOG.find(row=>row.isin === isin);
  const candidate = byId ?? byIsin;
  if (!candidate || candidate.ticker === 'CASH') return null;
  if (ticker && candidate.ticker !== ticker) return null;
  if (isin && candidate.isin !== isin) return null;
  if (exchange && candidate.mic !== exchange) return null;
  if (currency && candidate.currency !== currency) return null;
  if (assetClass && (candidate.shareClass === 'SPOT') !== ['CRYPTO','CRYPTOCURRENCY','SPOT'].includes(assetClass)) return null;
  // ISIN identifies the security, but multiple listings may share an ISIN, ticker and currency.
  if (!byId && (!exchange || !currency)) return null;
  return candidate;
}
