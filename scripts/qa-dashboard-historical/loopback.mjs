import {Socket} from 'node:net';

const local = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
const fetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (['http:', 'https:'].includes(url.protocol) && !local.has(url.hostname)) throw new TypeError('External transport disabled');
  return fetch(input, options);
};
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof options === 'object' ? options?.host ?? options?.hostname : args[1];
  if (typeof host === 'string' && !local.has(host)) throw new Error('External transport disabled');
  return connect.apply(this, args);
};
