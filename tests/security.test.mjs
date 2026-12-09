import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAllowedOrigins, checkRequest } from '../server/security.js';

const allowed = buildAllowedOrigins(3001, '');
const check = (headers, req) => checkRequest({ host: 'localhost:3001', ...headers }, allowed, req);

test('accepts same-origin and dev-server requests', () => {
  assert.equal(check({}), null);
  assert.equal(check({ origin: 'http://localhost:5173', 'sec-fetch-site': 'same-site' }), null);
  assert.equal(check({ host: '127.0.0.1:3001' }), null);
  assert.equal(check({ host: '[::1]:3001' }), null);
});

test('rejects foreign Host (DNS rebinding)', () => {
  assert.ok(check({ host: 'evil.com' }));
  assert.ok(check({ host: '192.168.1.5:3001' }));
});

test('rejects foreign Origin and cross-site fetches', () => {
  assert.ok(check({ origin: 'https://evil.com' }));
  assert.ok(check({ 'sec-fetch-site': 'cross-site' }));
});

test('opaque origin only allowed for static preview assets', () => {
  assert.ok(check({ origin: 'null' }, { method: 'GET', path: '/api/run' }));
  assert.ok(check({ origin: 'null' }, { method: 'POST', path: '/workspace-preview/a.js' }));
  assert.equal(check({ origin: 'null' }, { method: 'GET', path: '/workspace-preview/a.js' }), null);
});
