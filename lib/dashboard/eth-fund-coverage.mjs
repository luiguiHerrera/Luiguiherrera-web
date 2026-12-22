import {ETH_FLOW_FUNDS} from './eth-etf-flows-preview.mjs';

// The anonymous fund feed can encode an unreported fund as zero. The same
// publisher's Fund × day table distinguishes a blank from an explicit zero.
export function readEthDailyTable(html) {
  const segments = [];
  for (const match of html.matchAll(/<script\b[^>]*>\s*self\.__next_f\.push\((\[[\s\S]*?\])\);?\s*<\/script>/g)) {
    const [type, text] = JSON.parse(match[1]);
    if (type === 1 && typeof text === 'string') segments.push(text);
  }
  const tables = [];
  for (const line of segments.join('').split('\n')) {
    if (!line.includes('"by-day"') || !line.includes('"Ethereum ETFs by fund"')) continue;
    const record = JSON.parse(line.slice(line.indexOf(':') + 1));
    const region = record[3];
    if (region?.['aria-label'] !== 'Ethereum ETFs by fund') continue;
    for (const tab of region.children?.[3]?.tabs ?? []) {
      if (tab.key === 'by-day') tables.push(tab.content?.[3]);
    }
  }
  if (tables.length !== 1) throw Error('ETH daily coverage table unavailable or ambiguous');
  const {cols, daily} = tables[0] ?? {};
  const symbols = cols?.map(col => col.ticker);
  if (!Array.isArray(symbols) || symbols.length !== ETH_FLOW_FUNDS.length ||
      !ETH_FLOW_FUNDS.every(ticker => symbols.includes(ticker)) || !Array.isArray(daily) || !daily.length) {
    throw Error('ETH coverage universe changed');
  }
  const days = new Map();
  for (const row of daily) {
    if (days.has(row.key) || !/^\d{4}-\d{2}-\d{2}$/.test(row.key) || typeof row.partial !== 'boolean' ||
        !Array.isArray(row.cells) || row.cells.length !== symbols.length ||
        !row.cells.every(n => n === null || Number.isFinite(n)) || !(row.total === null || Number.isFinite(row.total))) {
      throw Error('Invalid ETH daily coverage');
    }
    if (!row.partial && row.cells.every(Number.isFinite)) {
      const total = row.cells.reduce((sum,value) => sum + value, 0);
      // The public matrix reports millions to three decimals.
      if (row.total === null || Math.abs(total-row.total) > (row.cells.length+1)*0.0005+1e-8) {
        throw Error('ETH coverage table total does not reconcile');
      }
    }
    days.set(row.key, {partial:row.partial, total:row.total, values:new Map(symbols.map((s,i) => [s,row.cells[i]]))});
  }
  return days;
}

export function reconcileEthFundFeed(feed, table) {
  // The feed rounds millions of USD to one decimal. The table retains more precision.
  const equalAtFeedPrecision = (a,b) => Math.abs(a-b) <= 0.050001;
  const days = feed.days.map(row => {
    const evidence = table.get(row.date);
    if (!evidence || !Array.isArray(row.funds)) throw Error('ETH coverage missing for ' + row.date);
    const funds = row.funds.map(fund => {
      if (!evidence.values.has(fund.ticker)) throw Error('Unknown ETH coverage ticker');
      const value = evidence.values.get(fund.ticker);
      if (value === null || fund.netFlowUsdM === null) return {...fund,netFlowUsdM:null};
      if (!Number.isFinite(fund.netFlowUsdM) || !equalAtFeedPrecision(value,fund.netFlowUsdM)) throw Error('ETH fund amounts disagree');
      return fund;
    });
    if (row.totalUsdM != null && evidence.total != null && !equalAtFeedPrecision(row.totalUsdM,evidence.total)) {
      throw Error('ETH daily totals disagree');
    }
    const partial = evidence.partial || evidence.total === null || funds.some(f => f.netFlowUsdM === null);
    return {...row, funds, ...(partial ? {status:'partial'} : {})};
  });
  return {...feed, days, coverageSource:'fund-day-table'};
}
