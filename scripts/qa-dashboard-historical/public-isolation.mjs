import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const cache = new Map();
const passive = "lib/regime-engine-v2/operations/pipeline-capture.ts";
const permitted = new Set([passive,"lib/regime-engine-v2/capture.ts","lib/regime-engine-v2/math.ts","lib/regime-engine-v2/temporal.ts","lib/regime-engine-v2/contract.ts"]);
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
        if (child.startsWith('lib/regime-engine-v2/')) {
          assert.ok(permitted.has(child), file+' > '+child);
          if (!permitted.has(file)) {
            assert.equal(file, 'lib/dashboard/adapters/vix-term-structure.ts');
            assert.equal(child, passive);
            assert.deepEqual(node.importClause.namedBindings.elements.map(e => e.name.text), ['readObservedResponse']);
          }
        }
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
  return {entry, internalRuntimeModules:seen.size, unresolvedDynamicImports:0, passiveVxTap:seen.has(passive), activeV2EntryPoints:0, v2ShadowFlags:0};
});

const {readObservedResponse, pipelineScope} = await import('file://' + path.join(root, passive));
const identity = {sourceId:'FIXTURE', sourceUrl:'https://example.invalid/local', sourceVersion:'1'};
for (const legacy of ['ON','OFF']) for (const job of ['ON','OFF']) {
  process.env.V2_SHADOW=legacy; process.env.V2_SHADOW_JOB_ENABLED=job;
  const response = {text:async()=>'same bytes',arrayBuffer:()=>assert.fail('Public read tried a V2 capture')};
  assert.equal(await readObservedResponse(response, identity),'same bytes');
}
const scoped = pipelineScope();
await scoped.run(()=>readObservedResponse(new Response('same bytes'),identity));
assert.equal(scoped.captures.length,1);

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
assert.throws(legacy.default, error => error.digest === 'NEXT_REDIRECT;replace;/analisisyperpectivas;307;');
const edition = function Edition() {};
const english = loadRoute('app/en/weekly-report/page.tsx', {
  '@/components/reports/EnglishNovemberReportEdition': {EnglishNovemberReportEdition: edition},
  '@/lib/reports/second-november-2026.en': {secondNovember2026EnglishReport: {title: 'title', summary: 'summary'}},
  '@/lib/seo/site': {getRouteMetadata: () => ({}), SITE_URL: 'https://example.invalid'},
});
assert.equal(english.default().type, edition);
console.log(JSON.stringify({routes:results, publicFlagCombinations:4, scopedCapturePositiveControl:true,
  spanishWeeklyRedirect:'/analisisyperpectivas', englishWeeklyEdition:'secondNovember2026EnglishReport'}, null, 2));
