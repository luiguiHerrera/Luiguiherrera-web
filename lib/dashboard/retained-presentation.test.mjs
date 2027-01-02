import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import PriceParticipationCard from '../../components/dashboard/PriceParticipationCard.tsx';
import { buildPriceParticipation } from './price-participation.ts';
import { buildPriceParticipationMonthSummary } from './price-participation-month.ts';

const resolution = registerHooks({ resolve(name, context, next) {
  return next(name === 'next/navigation' ? 'next/navigation.js' : name, context);
} });
const { VixTermStructureModule } = await import('../../components/dashboard/VixTermStructureModule.tsx');
resolution.deregister();

test('retained McClellan stays visible at equal dates without treating a new month as a failure', () => {
  const date = '2026-12-31', asOf = '2027-01-01T10:00:00Z';
  const input = {
    priceThrough: date, refreshStatus: 'current', authority: {id:'fixture', sourceUrl:'', retrievedAt:asOf},
    series: ['SPY','RSP'].map(ticker => ({ticker, points:[{date,close:100}]})),
    breadth: { cutoffDate:date, stale:false, retained:true,
      points:[{date,advances:200,declines:300,oscillator:-2,summation:0}] },
  };
  const month = buildPriceParticipationMonthSummary(input,asOf);
  assert.deepEqual([month.spyReturnPct,month.relativePp,month.cutoffDate],[null,null,null]);
  for (const locale of ['es','en']) {
    const summary = data => renderToStaticMarkup(createElement(PriceParticipationCard, {input:data,asOf,locale})).split('<details')[0];
    const held = summary(input);
    const notice = locale==='en' ? /McClellan · Retained snapshot/ : /McClellan · Corte conservado/;
    assert.match(held,notice);
    assert.match(held,locale==='en'? /No common close for this month yet/ : /Aún no hay un cierre común para este mes/);
    assert.match(held,locale==='en'? /−2\.0/ : /−2,0/);
    assert.match(held,locale==='en'? /Unavailable/ : /No disponible/);
    const current = {...input,breadth:{...input.breadth,retained:false}};
    assert.doesNotMatch(summary(current),notice);
    const deferred = summary({...input,refreshStatus:'retained'});
    assert.match(deferred,notice);
    assert.match(deferred,locale==='en'?/The source could not be refreshed/:/No se pudo actualizar la fuente/);
    const stale = summary({...input,breadth:{...current.breadth,stale:true}});
    assert.match(stale,locale==='en'?/breadth source has an update pending/:/fuente de amplitud tiene una actualización pendiente/);
    assert.doesNotMatch(stale,notice);
    assert.deepEqual(buildPriceParticipation(input).rows, buildPriceParticipation(current).rows);
  }
});

test('VX status is green only for the current automated curve, independently of contango', () => {
  const curve = {
    sourceStatus:'automated', settlementDate:'2026-12-23', publicationHash:'a'.repeat(64),
    classification:'Contango moderado', interpretation:'', points:[{label:'VX1',value:18},{label:'VX2',value:19}],
    m1m2Spread:1, m1m2SlopePct:5.56, m1m3Spread:null, m1m3SlopePct:null,
  };
  for (const pathname of ['/dashboard','/en/dashboard']) {
    const status = patch => renderToStaticMarkup(createElement(PathnameContext.Provider,{value:pathname},
      createElement(VixTermStructureModule,{data:{...curve,...patch}}))).split('data-vix-status')[1].split('</div>')[0];
    const green = /bg-\[#6f8f7b\]|bg-sage/;
    assert.match(status({}),green);
    assert.match(status({refreshStatus:'retained'}),pathname.startsWith('/en')?/Retained snapshot/:/Corte conservado/);
    for(const patch of [{refreshStatus:'retained'},{sourceStatus:'pending'},{sourceStatus:'unavailable'},{sourceStatus:'manual_fallback'},{settlementDate:null},{publicationHash:undefined}]) {
      assert.match(status(patch),/bg-brass(?=[ "])/);
      assert.doesNotMatch(status(patch),green);
    }
  }
});
