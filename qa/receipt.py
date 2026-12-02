"""Submit small, nonfinancial admission receipts. Full browser payloads stay inside the runner."""
import collections, hashlib, json, os, pathlib, sys
evidence = pathlib.Path(os.environ['RUNNER_TEMP']) / 'dashboard-audit'
views = json.loads((pathlib.Path(__file__).parent / 'views.json').read_text())['views']
scope = {'final':views['candidate']['commit'], 'finalTree':views['candidate']['tree'], 'frozen':views['frozen']['commit']}
engine = sys.argv[1]
def safe_load(path):
    if not path.is_file(): return None
    data = path.read_bytes()
    return json.loads(data), hashlib.sha256(data).hexdigest()
result = {'engine':engine,'commit':scope['final'],'tree':scope['finalTree'],'base':scope['frozen'],
          'runId':os.getenv('GITHUB_RUN_ID'),'attempt':os.getenv('GITHUB_RUN_ATTEMPT'),'checks':{}}
parity = safe_load(evidence/(engine+'-parity.json'))
if parity:
    d,sha = parity
    counts = collections.Counter()
    for r in d.get('axeReceipts',[]):
        for i in r.get('incomplete',[]): counts[i['rule']] += i['nodes']
    result['checks']['parity']={'receiptSHA256':sha,'version':d.get('version'),'pages':len(d.get('receipts',[])),
        'pageFailures':[(r.get('variant'),r.get('route')) for r in d.get('receipts',[]) if 'error' in r],
        'transitions':len(d.get('transitions',[])),
        'stateFailures':[(r.get('variant'),r.get('locale'),r.get('phase')) for r in d.get('transitions',[]) if 'error' in r],
        'axePasses':sum(r.get('passCount',0) for r in d.get('axeReceipts',[])),
        'violations':sum(len(r.get('violations',[])) for r in d.get('axeReceipts',[])),
        'incompleteNodesByRule':dict(counts),
        'renderedContrast':[{'port':r.get('port'),'route':r.get('path'),'scope':r.get('scope'),
          'targets':len(r.get('contrast',[])),'measured':sum((t.get('pixels') or 0)>=2 for t in r.get('contrast',[])),
          'failures':sum(not t.get('pass') or (t.get('pixels') or 0)<2 for t in r.get('contrast',[])),
          'lowestRatio':min((t['ratio'] for t in r.get('contrast',[]) if t.get('ratio') is not None),default=None)} for r in d.get('axeReceipts',[])],
        'csvSHA256':sorted({r['result']['csv'] for r in d.get('transitions',[]) if isinstance(r.get('result',{}).get('csv'),str)})}
legacy=safe_load(evidence/(engine+'.json'))
if legacy:
    d,sha=legacy
    result['checks']['existingAudit']={'receiptSHA256':sha,'version':d.get('browserVersion'),'journeys':len(d.get('reports',[])),
      'failedSteps':[{'locale':r.get('language'),'width':r.get('width'),'steps':[err['step'] for err in r.get('errors',[])]} for r in d.get('reports',[]) if r.get('errors')],
      'browserErrors':sum(len(r.get('pageErrors',[])) for r in d.get('reports',[])),
      'axeViolations':sum(len(a.get('violations',[])) for r in d.get('reports',[]) for a in r.get('axe',[]))}
# Retain structural selectors and assertion categories, never page text or CSV bodies.
import re
def safe_selector(value):
    return value if re.fullmatch(r"[a-zA-Z0-9._#():>+ ~*=-]{1,240}", value) else 'complex-selector'
def diagnose(error):
    tokens = ('Timeout', 'timeout', 'Missing contrast target', 'Unsupported ink', 'Unsupported composited layer opacity',
              'Unsupported ink filter', 'strict mode violation', 'Browser emitted runtime errors', 'Expected values',
              'A composed foreground', 'Expanded page overflows', 'scrollIntoView', 'screenshot', 'to be visible',
              'Call log', 'color-contrast', 'Invalid character', 'SyntaxError', 'document', 'getImageData')
    names = ('chartReferenceLabel', 'overview-date', 'flow-samples', 'flow-observation', 'flow-coverage',
             'vix-spot-caption', 'vx-caption','data-vix-chart','data-vix-spot-chart','price-reference-60')
    more = ('Repainting changed','Masking changed','Contrast target outside','Duplicate contrast','Every axe target','pinned.passCount','Expected','strictEqual','detached','visible','Locator','assert','Timeout','navigation','ENOENT','axis dates must clear')
    matches = [t for t in tokens + names + more if t in error]
    # Include DOM roles, CSS classes and test phase as diagnostics. Page data stays private.
    if 'Missing contrast target' in error:
        tail=error.partition('original=')[2] or error.partition('Missing contrast target')[2]
        matches += ['css/'+token for token in re.findall(r'(?<![a-zA-Z0-9])(time|span|strong|td|th|tr|caption|tooltip|button|table|div)(?![a-zA-Z0-9])',tail,re.I)][:12]
        matches += ['target/'+token for token in re.findall(r'data-qa-contrast-node="([0-9]{1,5})"',error)][:1]
    if not matches:
        matches += ['error-shape/'+re.sub('[^a-zA-Z ]','',error.split(':')[0])[:55]]
    return matches
if parity:
    d = parity[0]
    result['pageDiagnostics'] = [{'path':r.get('route'), 'types':diagnose(r.get('error',''))} for r in d['receipts'] if r.get('error')]
    result['contrastDiagnostics'] = [{'path':r['path'], 'selector':safe_selector(t['selector']),
        'ratio':t.get('ratio'), 'ink':t.get('ink'), 'background':t.get('background'), 'pixels':t.get('pixels'),
        'method':t.get('method','full-page')} for r in d['axeReceipts'] for t in r['contrast'] if not t.get('pass') or (t.get('pixels') or 0)<2]
if legacy:
    result['journeyDiagnostics'] = [{'step':e['step'], 'types':diagnose(e.get('error','')),
        'previousContrast': [x.get('label') for x in r.get('measuredContrast',[])]}
        for r in legacy[0].get('reports',[]) for e in r.get('errors',[])]
def failures(report):
    return [{'route':r.get('route'), 'phase':r.get('phase'), 'locale':r.get('locale'), 'types':diagnose(r.get('error',''))}
            for r in report['receipts']+report['transitions'] if 'error' in r]
if parity:
    result['allDiagnostics']=failures(parity[0])
    result['selectorResolution']=[{'route':r['path'],'scope':r['scope'],'mismatches':r.get('originalMismatches',0)}
        for r in parity[0]['axeReceipts'] if r['port']=='31902']
previous=safe_load(evidence/'previous-parity.json')
if previous:
    result['previousAudit']={'sha256':previous[1],'failures':failures(previous[0])}
web=pathlib.Path(os.environ['RUNNER_TEMP'])/'web01'
web_oper=safe_load(web/('samples-'+engine+'.json'))
if web_oper:
    d,sha=web_oper
    result['checks']['web01Browser']={'receiptSHA256':sha,'samples':len(d.get('samples',[])),'manifestSHA256':d.get('manifestFileSha256')}
web_runtime=safe_load(web/'runtime-product.json')
if web_runtime:
    d,sha=web_runtime
    result['checks']['web01Runtime']={'receiptSHA256':sha,'PASS':d.get('PASS'),'resultCount':len(d.get('results',[]))}
log=pathlib.Path(os.environ['RUNNER_TEMP'])/'private-browser.log'
if log.is_file():
    text=log.read_text(errors='replace')
    patterns=['Operation not permitted','command not found','ENOENT','EACCES','ECONNREFUSED','Target page, context or browser has been closed','TimeoutError','AssertionError','npm error','Invalid hook call','MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND','Failed to compile','ENOSPC','Killed','Connection reset','Segmentation fault','Playwright Host validation warning']
    result['diagnostics']={k:text.count(k) for k in patterns if k in text}
    result['privateLogSHA256']=hashlib.sha256(log.read_bytes()).hexdigest()
# Restrict public diagnostics to known error classes and build stages.
for name in ('dashboard-candidate-server.log','dashboard-baseline-server.log','private-web01.log','private-web01-server.log'):
    source = pathlib.Path(os.environ['RUNNER_TEMP']) / name
    if source.is_file():
        value = source.read_text(errors='replace')
        markers = ['Compiled successfully', 'Starting TypeScript', 'Running TypeScript', 'Finished TypeScript',
                   'Generating static pages', 'Ready in', 'Failed to compile', 'Build error occurred',
                   'Cannot find module', 'Module not found', 'AssertionError', 'TimeoutError', 'ENOENT', 'ENOSPC',
                   'Permission denied', 'Operation not permitted', 'Target page, context or browser has been closed']
        result.setdefault('stages',{})[name] = {m:value.count(m) for m in markers if m in value}
dest = pathlib.Path(os.environ['RUNNER_TEMP'])/'public-qa'
dest.mkdir(exist_ok=True)
(dest/(engine+'.json')).write_text(json.dumps(result,indent=2)+'\n')
print('QA_RECEIPT '+json.dumps(result,sort_keys=True,separators=(',',':')))
