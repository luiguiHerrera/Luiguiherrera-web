import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const cache = new Map();
const routeEntries = ['app/(es)/dashboard/page.tsx','app/en/dashboard/page.tsx','app/(es)/page.tsx','app/en/page.tsx'];
function links(file) {
  if (cache.has(file)) return cache.get(file);
  const input = readFileSync(path.join(root, file), 'utf8');
  assert.doesNotMatch(input, /\bV2_SHADOW(?:_JOB_ENABLED)?\b/, file);
  const source = ts.transpileModule(input, {fileName:file, compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const ast = ts.createSourceFile(file + '.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = [];
  function visit(node) {
    let literal;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) literal = node.moduleSpecifier;
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
      literal = node.arguments[0];
      assert.ok(literal && ts.isStringLiteralLike(literal), 'unresolved dynamic module in ' + file);
    }
    if (literal && ts.isStringLiteralLike(literal)) {
      const id = literal.text;
      if (id.startsWith('@/') || id.startsWith('.')) {
        const base = id.startsWith('@/') ? id.slice(2) : path.join(path.dirname(file), id);
        const child = ['', '.ts','.tsx','.mjs','.js','/index.ts','/index.tsx'].map(ext => base+ext)
          .find(name => existsSync(path.join(root, name)) && /\.(?:[mc]?js|tsx?|json|css)$/.test(name));
        assert.ok(child, file + ' > ' + id);
        assert.ok(!child.startsWith('lib/regime-engine-v2/'), file + ' > ' + child);
        if (!/\.(?:css|json)$/.test(child)) found.push(child);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast); cache.set(file, found); return found;
}
const results = routeEntries.map(entry => {
  const seen = new Set();
  function walk(file) {if (seen.has(file)) return; seen.add(file); links(file).forEach(walk);}
  walk(entry);
  return {entry, internalRuntimeModules:seen.size, unresolvedDynamicImports:0, activeV2EntryPoints:0, v2ShadowFlags:0};
});

// Exercise both actual weekly route entry points; the dynamic V1 weekly builder
// has a separate error-propagation test and the public English edition is fixed.
const require = createRequire(path.join(root, 'package.json'));
function loadRoute(relative, bindings) {
  const input = readFileSync(path.join(root, relative), 'utf8');
  const js = ts.transpileModule(input, {fileName: relative, compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const routeModule = {exports: {}};
  new Function('require', 'module', 'exports', js)(id => {
    if (id in bindings) return bindings[id];
    if (id.startsWith('@/')) assert.fail('Unexpected route dependency: '+id);
    return require(id);
  }, routeModule, routeModule.exports);
  return routeModule.exports;
}
const legacy = loadRoute('app/(es)/informe-semanal/page.tsx', {});
assert.throws(legacy.default, error => error.digest === 'NEXT_REDIRECT;replace;/analisisyperpectivas;308;');
const {Children, Fragment} = require('react');
const edition = function Edition() {};
const schema = function JsonLd() {};
const report = {title: 'title', summary: 'summary', publishedAt: '2026-11-16', modifiedAt: '2026-11-17'};
const english = loadRoute('app/en/weekly-report/page.tsx', {
  '@/components/seo/JsonLd': {JsonLd: schema},
  '@/lib/seo/structured-data': {buildArticleJsonLd: (page, type, dates) => ({page,type,dates})},
  '@/components/reports/EnglishNovemberReportEdition': {EnglishNovemberReportEdition: edition},
  '@/lib/reports/second-november-2026.en': {secondNovember2026EnglishReport: report},
  '@/lib/seo/site': {getRouteMetadata: () => ({}), SITE_URL: 'https://example.invalid'},
});
const page = english.default();
assert.equal(page.type, Fragment);
const children = Children.toArray(page.props.children);
assert.deepEqual(children.map(child => child.type), [schema, edition]);
assert.deepEqual(children[0].props.data, {
  page: {pathname: '/en/weekly-report', language: 'en', name: report.title, description: report.summary},
  type: 'Article', dates: {datePublished: report.publishedAt, dateModified: report.modifiedAt},
});
console.log(JSON.stringify({routes:results,
  spanishWeeklyRedirect:'/analisisyperpectivas', englishWeeklyEdition:'secondNovember2026EnglishReport'}, null, 2));
