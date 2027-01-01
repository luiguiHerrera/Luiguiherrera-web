import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { aboutContent, aboutLinks } from './content';
import { getTranslatedPathname } from '../i18n/language-pairs.ts';
import { getRouteMetadata } from '../seo/site.ts';

// Render the real page; adapt only the framework image binding and CSS for Node.
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../components/about/AboutPage.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const loaded = { exports: {} as { AboutPage?: React.ComponentType<{ locale: 'es' | 'en' }> } };
new Function('require', 'module', 'exports', compiled)((name: string) => {
  if (name === 'next/image') return { default: ({ src, alt }: { src: string; alt: string }) => React.createElement('img', { src, alt }) };
  if (name.endsWith('.module.css')) return { default: {} };
  if (name === '@/lib/about/content') return { aboutContent, aboutLinks };
  return require(name);
}, loaded, loaded.exports);
const AboutPage = loaded.exports.AboutPage!;

const approvedSpanish = [
  'Luigui Herrera',
  'Doctorando en la Universidad de Huelva (UHU). Máster en Economía, Finanzas y Computación.',
  'Investigo cómo cambian los resultados de una estrategia al incluir costes y compararla con alternativas sencillas en las mismas fechas. También estudio cuánto dura la liquidez visible en el libro de órdenes.',
  'Soy ingeniero químico y asesor financiero certificado MiFID II.',
  'TD3 frente a 14 estrategias',
  'Comparé las estrategias en los mismos 228 viernes. Calculé las métricas por separado para cada una de las 10 semillas antes de promediarlas. La evaluación walk-forward no demostró superioridad de TD3.',
  'Portfolio Fragility Lab',
  '¿Cuánto riesgo aporta cada posición? En esta herramienta separo lo que ocurrió en episodios históricos de lo que ocurriría bajo un escenario hipotético. El ejemplo usa datos sintéticos.',
  'Market Dashboard',
  'Uso el panel para seguir la volatilidad y los flujos. Una prueba verifica que, si falta historial, el panel no confunda una estimación EWMA con un pronóstico GARCH.',
  '¿Seguirán ahí las 100 acciones?',
  'Reproduje el libro de órdenes del Nasdaq para estudiar la liquidez visible 10 ms después. En seis jornadas de evaluación, añadir el perfil de la cola apenas redujo el error medio de Brier. También medí el tiempo de cálculo por mensaje. No envié órdenes reales.',
  'Para situar cada sesión en su contexto, consulto los niveles históricos y el panel de mercado.',
  'Me interesa entender por qué ocurre lo que observo, encontrar una forma de comprobarlo y poder explicarlo con sencillez. Cuando una explicación me convence demasiado, procuro averiguar qué podría estar pasando por alto.',
  '¿Por qué ocurre?',
  'Encontrar una anomalía en los datos despierta mi curiosidad. Me interesa entender qué podría producirla y en qué condiciones dejaría de existir.',
  'Para estudiar el efecto del cambio de mes, comparo la evidencia desde 1950 con la de los últimos diez años.',
  '¿Qué cambiaría mi conclusión?',
  'Cuando una idea me parece especialmente buena, tengo más cuidado con los supuestos que la sostienen.',
  '¿Habría elegido la misma versión de TD3 si el efectivo de la cartera generara intereses? Al comprobarlo, la respuesta fue no.',
  '¿Dónde puedo estar equivocado?',
  'Me interesa identificar cuánto depende una decisión de que mis estimaciones sean correctas y qué ocurre cuando dejan de serlo.',
  'Una cartera aparentemente diversificada puede depender de una misma fuente de riesgo. Por eso analizo cuánto aporta realmente cada posición al riesgo conjunto.',
  'Veo los mercados como una figura de muchas dimensiones. Cada variable que calculo me da información sobre alguna de sus caras. El juego consiste en acercarme lo más posible a reconocer qué forma tiene la figura en ese momento de tiempo.',
  'Busco reunir en un mismo lugar lo que uso para hacer seguimiento a mis inversiones: análisis cuantitativo, escenarios y herramientas que voy investigando y construyendo para reconocer patrones en el mercado y entender cómo encajan las distintas caras de esa figura.',
  'También quiero que se entienda de forma sencilla cómo llego a cada observación: qué datos la sostienen, qué límites tiene y qué me llevaría a revisarla.',
  'No ofrezco ningún tipo de asesoramiento financiero a través de esta web. Comparto información para que puedas leerla y decidir, según tu propio criterio, si te resulta útil y cómo usarla.',
];
function text(html: string) { return html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim(); }

test('The Spanish page renders every approved paragraph verbatim, with the requested heading hierarchy', () => {
  const html = renderToStaticMarkup(<AboutPage locale="es" />);
  const rendered = text(html);
  for (const paragraph of approvedSpanish) assert.ok(rendered.includes(paragraph), paragraph);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.equal((html.match(/<h2\b/g) ?? []).length, 3);
  assert.equal((html.match(/<h3\b/g) ?? []).length, 7);
  assert.doesNotMatch(html, /me preocupa|Lo que comparto|Entender antes de decidir/);
});

for (const locale of ['es', 'en'] as const) {
  test(`The ${locale} page uses the exact external destinations with new-tab safety and localized descriptions`, () => {
    const html = renderToStaticMarkup(<AboutPage locale={locale} />);
    for (const link of aboutLinks) {
      assert.ok(html.includes(`href="${link.href}"`));
      assert.ok(html.includes(aboutContent[locale].linkCaptions[link.id]));
      assert.match(html, new RegExp(`href="${link.href}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"`));
    }
    const anchors = [...html.matchAll(/<a\b([^>]*)>/g)].map(match => match[1]);
    assert.match(html, /href="#projects"/);
    assert.match(html, /id="projects"/);
    for (const attrs of anchors.filter(attrs => !attrs.includes('href="#projects"'))) {
      assert.match(attrs, /target="_blank" rel="noopener noreferrer"/);
    }
    const headings = [...html.matchAll(/<h3><a href="([^"]+)"/g)].map(match => match[1]);
    const destinations = locale === 'es'
      ? ['/investigacion/td3', '/fragilidad-de-portafolio', '/dashboard', '/investigacion/cien-acciones-nasdaq']
      : ['/en/research/td3', '/en/portfolio-fragility', '/en/dashboard', '/en/research/one-hundred-nasdaq-shares'];
    assert.deepEqual(headings, destinations);
    const thinking = html.split('<h2 id="about-thinking-title">')[1].split('<h2 id="about-why-title">')[0];
    assert.deepEqual([...thinking.matchAll(/href="([^"]+)"/g)].map(match => match[1]), [
      locale === 'es' ? '/investigacion/el-fantasma-de-una-anomalia' : '/en/research/the-ghost-of-an-anomaly',
      destinations[0], destinations[1],
    ]);
    for (const repo of ['drl-portfolio-evaluation', 'portfolio-fragility-lab', 'Luiguiherrera-web']) {
      assert.ok(html.includes('href="https://github.com/luiguiHerrera/' + repo + '"'));
    }
    assert.match(text(html), /228 (viernes|Fridays)/);
    assert.match(text(html), /10 (semillas|training seeds)/);
    assert.doesNotMatch(text(html), /Market Lab|364 (semanas|weeks)|50 (semillas|training seeds)/);
    assert.ok(html.includes(aboutContent[locale].newTab));
    assert.match(html, /\/images\/about\/many-faces.webp/);
    assert.doesNotMatch(html, /<canvas|<iframe/);
    if (locale === 'en') {
      assert.match(text(html), /PhD student at the University of Huelva/);
      assert.doesNotMatch(text(html), /doctorando|Cómo pienso|Trayectoria y formación|Me ocupa/);
    }
  });
}

test('Language switching and canonical metadata map directly to the equivalent About page', () => {
  assert.equal(getTranslatedPathname('/sobre-mi', 'en'), '/en/about');
  assert.equal(getTranslatedPathname('/en/about', 'es'), '/sobre-mi');
  for (const path of ['/sobre-mi', '/en/about']) {
    const metadata = getRouteMetadata(path);
    assert.equal(metadata.alternates?.canonical, 'https://www.luiguiherrera.com' + path);
    assert.deepEqual(metadata.alternates?.languages, { es: 'https://www.luiguiherrera.com/sobre-mi', en: 'https://www.luiguiherrera.com/en/about', 'x-default': 'https://www.luiguiherrera.com/sobre-mi' });
  }
});
