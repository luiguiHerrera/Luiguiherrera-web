// Exercise the current SSR surfaces through their actual router locale and source adapter.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { HomeDashboardPreview } from '../../components/home/HomeDashboardPreview.tsx';
import { buildVixDashboardData, getVixData } from './adapters/vix.ts';
import { riskSessionDates } from './risk-history-source.ts';

// Next resolves this extensionless framework import during the production build.
const nodeResolution = registerHooks({ resolve(name, context, next) {
  return next(name === 'next/navigation' ? 'next/navigation.js' : name, context);
} });
const { VixModule } = await import('../../components/dashboard/VixModule.tsx');
nodeResolution.deregister();
const dates = ['2026-11-20', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27', '2026-11-30'];
const values = [20, 20.25, 20.5, 21, 21.25, 21.96];
const curve = {
  sourceStatus: 'automated', classification: 'Contango', settlementDate: '2026-12-01',
  points: [19.5, 20.25, 20.75].map((value, i) => ({label: `VX${i + 1}`, value})),
};
function observed(patch = {}) {
  const data = buildVixDashboardData(dates.map((date, i) => ({ date, value: values[i] })));
  return { ...data, spot: { ...data.spot, ...patch } };
}
function surfaces(locale, data) {
  const pathname = locale === 'en' ? '/en/dashboard' : '/dashboard';
  const dashboard = renderToStaticMarkup(createElement(PathnameContext.Provider, { value: pathname }, createElement(VixModule, { data })));
  const home = renderToStaticMarkup(createElement(HomeDashboardPreview, { locale, vix: data, vixTermStructure: curve }));
  const cards = home.match(/<article\b[^>]*>[\s\S]*?<\/article>/g);
  const spotCard = cards.find(card => card.includes('>VIX</span>'));
  const curveCard = cards.find(card => card.includes('VX1'));
  assert.ok(spotCard && curveCard, 'Independent home cards for VIX and its futures');
  return { dashboard, spotCard, curveCard };
}
function metric(html, label) {
  const match = html.match(new RegExp(`<p[^>]*>${label}</p><p[^>]*>([^<]*)</p>`));
  assert.ok(match, label);
  return match[1];
}

for (const locale of ['es', 'en']) {
  const en = locale === 'en';
  const close = en ? 'VIX · last close' : 'VIX · último cierre';
  const classification = en ? 'Classification' : 'Clasificación';
  const percentile = en ? 'Percentile · Full source series' : 'Percentil · Serie completa de la fuente';
  const absent = en ? 'Unavailable' : 'No disponible';
  const change = en ? 'change' : 'Cambio';
  const decimal = value => new Intl.NumberFormat(locale, {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(value);
  test(`${locale}: a FRED timeout shows the verified published spot and economic date on both surfaces`, async () => {
    const data = await getVixData({ fetcher: async () => new Response('', {status: 504}) });
    const {dashboard, spotCard, curveCard} = surfaces(locale, data);
    assert.equal(metric(dashboard, close), decimal(17.39));
    assert.equal(metric(dashboard, percentile), en ? 'not enough history' : 'Historial insuficiente');
    assert.match(dashboard, en ? /Delayed data/ : /Datos con retraso/);
    assert.match(spotCard, /<time dateTime="2026-12-18"/);
    assert.match(spotCard, en ? /Delayed data/ : /Datos retrasados/);
    assert.match(curveCard, /<time dateTime="2026-12-01"/);
  });
  const providerCases = [
    ['empty history', buildVixDashboardData([])], ['missing model', null],
    ...Object.entries({ absent: {latestVix: null}, NaN: {latestVix: NaN}, infinite: {latestVix: Infinity}, negative: {latestVix: -1},
      undated: {lastObservationDate: null}, 'invalid date': {lastObservationDate: '2026-02-30'},
      'obsolete values': {dataStatus: 'unavailable'}, demonstration: {dataStatus: 'demo'},
    }).map(([name, patch]) => [name, observed(patch)]),
  ];
  for (const [name, data] of providerCases) test(`${locale}: ${name} cannot supply a VIX reading or suppress independent VX data`, () => {
    const before = structuredClone(data);
    const {dashboard, spotCard, curveCard} = surfaces(locale, data);
    for (const name of [close, classification, 'Momentum', percentile]) assert.equal(metric(dashboard, name), absent);
    assert.doesNotMatch(dashboard, /data-vix-history-reference|NaN|Infinity|aria-label="VIX \d/);
    assert.ok(spotCard.includes(absent));
    assert.doesNotMatch(spotCard, /<time|21[.,]96|Normal bajo|Low normal|normal range|rango normal/);
    assert.match(curveCard, /VX1/);
    assert.match(curveCard, /VX3/);
    assert.match(curveCard, /<time dateTime="2026-12-01"/);
    assert.deepEqual(data, before);
  });
  test(`${locale}: observed and retained FRED closes retain their economic date and source precision`, () => {
    for (const dataStatus of ['automated', 'delayed']) {
      const {dashboard, spotCard, curveCard} = surfaces(locale, observed({dataStatus}));
      assert.equal(metric(dashboard, close), decimal(21.96));
      assert.equal(metric(dashboard, en ? `1D ${change}` : `${change} 1D`), en ? '+0.7 pp' : '+0,7 pp');
      assert.equal(metric(dashboard, en ? `5D ${change}` : `${change} 5D`), en ? '+2.0 pp' : '+2,0 pp');
      assert.equal(metric(dashboard, en ? `21D ${change}` : `${change} 21D`), absent);
      assert.ok(spotCard.includes(decimal(21.96)));
      assert.match(spotCard, /<time dateTime="2026-11-30"/);
      assert.match(curveCard, /<time dateTime="2026-12-01"/);
      if (dataStatus === 'delayed') {
        assert.match(dashboard, en ? /Delayed data/ : /Datos con retraso/);
        assert.match(spotCard, en ? /Delayed data/ : /Datos retrasados/);
      }
    }
  });
  test(`${locale}: real momentum comparisons retain their direction and the full-source percentile requires 252 closes`, () => {
    const trends = [
      [[14, 14, 14, 14, 14, 14], en ? 'Stable' : 'Estable'],
      [[14, 14.2, 14.4, 14.6, 14.8, 15], en ? 'Rising' : 'Subiendo'],
      [[18, 17, 16.5, 16, 15.5, 15], en ? 'Falling' : 'Bajando'],
      [[20, 22, 24, 26, 28, 32], en ? 'Rising fast' : 'Subiendo rápido'],
    ];
    for (const [closes, direction] of trends) {
      const model = buildVixDashboardData(dates.map((date, index) => ({date, value: closes[index]})));
      assert.equal(metric(surfaces(locale, model).dashboard, 'Momentum'), direction);
    }
    const history = riskSessionDates('2025-01-02', '2026-11-30').slice(-252).map(date => ({ date, value: 14 }));
    const full = surfaces(locale, buildVixDashboardData(history));
    assert.match(metric(full.dashboard, percentile), / · p100$/);
    const belowMinimum = surfaces(locale, buildVixDashboardData(history.slice(1)));
    assert.doesNotMatch(metric(belowMinimum.dashboard, percentile), /p[0-9]/);
    assert.equal(metric(belowMinimum.dashboard, percentile), en ? 'not enough history' : 'Historial insuficiente');
  });
  test(`${locale}: unknown or unsupported VIX momentum cannot produce a stable trend label`, () => {
    for (const patch of [{vixTrend: 'unknown'}, {vixTrend: null}, {vixTrend: undefined},
      {vixTrend: 'stable', change1d: null, change5d: null}, {change1d: Infinity, change5d: NaN, vixPercentile: NaN}]) {
      const {dashboard} = surfaces(locale, observed(patch));
      assert.equal(metric(dashboard, 'Momentum'), absent);
      assert.equal(metric(dashboard, en ? 'Trend' : 'Tendencia'), absent);
      assert.doesNotMatch(dashboard, /NaN|Infinity/);
      if ('vixPercentile' in patch) assert.equal(metric(dashboard, percentile), absent);
    }
  });
}
