import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readVisibilityMarker} from '../lib/operations/supervisor-visible.ts';

const repository = 'luiguiHerrera/Luiguiherrera-web';
const context = 'dashboard/release-read';
const deploymentUrl = /^https:\/\/luiguiherrera-[a-z0-9]{9}-luigui-herrera-s-projects\.vercel\.app$/;

export function productionSha(event) {
  const d = event.deployment, status = event.deployment_status;
  assert.equal(event.repository.full_name, repository);
  assert.equal(d.creator.login, 'vercel[bot]');
  assert.equal(status.creator.login, 'vercel[bot]');
  assert.equal(d.environment, 'Production');
  assert.equal(status.state, 'success');
  assert.match(status.environment_url, deploymentUrl);
  assert.match(d.sha, /^[a-f0-9]{40}$/);
  return d.sha;
}

async function readHtml(route, request) {
  const response = await request('https://www.luiguiherrera.com' + route, {
    redirect:'error', signal:AbortSignal.timeout(48_000), headers:{Accept:'text/html'},
  });
  const reader = response.body?.getReader();
  if (!reader) throw Error('Empty response');
  try {
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/html\b/i);
    const chunks = [];
    let size = 0;
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      size += row.value.length;
      assert.ok(size <= 8 * 1024 * 1024, 'Public page exceeds the receipt bound');
      chunks.push(row.value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally { await reader.cancel().catch(() => undefined); }
}

export async function readLanguage(locale, sha, request = fetch) {
  assert.ok(['es','en'].includes(locale));
  const prefix = locale === 'en' ? '/en' : '';
  const home = await readHtml(prefix || '/', request);
  const dashboard = await readHtml(prefix + '/dashboard', request);
  const versions = [home, dashboard].map(html => {
    assert.match(html, new RegExp('<html\\b[^>]*\\blang="' + locale + '"'));
    const matches = [...html.matchAll(/\bdata-market-snapshot="([a-f0-9]{64})"/g)];
    assert.equal(matches.length, 1, 'Expected one market publication on the page');
    return matches[0][1];
  });
  assert.equal(versions[0], versions[1], 'Home and dashboard have different market publications');
  assert.match(home, /\bdata-home-dashboard-preview=/);
  return {market:versions[0], observations:readVisibilityMarker(dashboard, locale, sha)};
}

// The job's SHA-scoped concurrency serializes claims. A lost runner leaves a pending
// receipt requiring inspection, including if it stopped between claim and first GET.
export async function inspectOnce(sha, {latest, record, read = readLanguage}) {
  const previous = await latest(sha);
  if (previous === 'success') return 'already verified';
  if (previous) throw Error('A prior attempt exists (' + previous + '). Inspect its receipt.');
  await record(sha, 'pending', 'Started the bounded public read');
  try {
    const es = await read('es', sha);
    const en = await read('en', sha);
    assert.deepEqual(es, en, 'English and Spanish render different observations');
  } catch {
    await record(sha, 'failure', 'Could not verify the public release or bilingual observations');
    throw Error('Public release verification failed');
  }
  await record(sha, 'success', 'Both public dashboards serve the release and identical observations');
  return 'verified';
}

function latest(sha) {
  const endpoint = 'repos/' + repository + '/commits/' + sha + '/statuses?per_page=100';
  // This endpoint orders newest first. Protect against an unrelated status with the same name.
  const states = execFileSync('gh', ['api', '--paginate', endpoint, '--jq',
    '.[] | select(.context == "' + context + '" and .creator.login == "github-actions[bot]") | .state'],
    {encoding:'utf8'}).trim();
  return states.split('\n')[0];
}

function record(sha, state, description) {
  const target = 'https://github.com/' + repository + '/actions/runs/' + process.env.GITHUB_RUN_ID;
  execFileSync('gh', ['api', '--silent', '--method', 'POST', 'repos/' + repository + '/statuses/' + sha,
    '-f', 'context=' + context, '-f', 'state=' + state, '-f', 'description=' + description, '-f', 'target_url=' + target]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  assert.equal(process.env.GITHUB_EVENT_NAME, 'deployment_status');
  assert.match(process.env.GITHUB_RUN_ID, /^\d+$/);
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const sha = productionSha(event);
  console.log(sha, await inspectOnce(sha, {latest, record}));
}
