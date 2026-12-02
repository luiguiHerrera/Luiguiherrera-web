// Loaded only by the local WEB-03 test server. Record hostnames, never paths or credentials.
import {appendFileSync} from 'node:fs';
import {Socket} from 'node:net';

const trace = process.env.WEB03_QA_NETWORK_TRACE;
if (!trace || process.env.VERCEL_ENV !== 'preview') throw Error('A private preview test trace is required');
const local = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const seen = new Set();
function record(host) {
  if (seen.has(host)) return;
  seen.add(host);
  appendFileSync(trace, JSON.stringify({blockedHost: host}) + '\n');
}
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === 'string' || input instanceof URL ? input : input.url;
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || local.has(url.hostname)) return originalFetch(input, init);
  record(url.hostname);
  return new Response('Controlled provider outage', {status:503});
};
// Cover clients that bypass global fetch (Node HTTP and SDK transports).
const originalConnect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const normalized = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof normalized === 'object' ? normalized.host ?? normalized.hostname : args[1];
  if (typeof host === 'string' && !local.has(host)) {
    record(host);
    throw Error('WEB-03 test transport denied');
  }
  return originalConnect.apply(this, args);
};
