import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSearchUrl, summarize } from '../src/features/global-search/logic.js';

test('buildSearchUrl encodes the query and flags', () => {
  assert.equal(
    buildSearchUrl({ q: 'a b#%', matchCase: true, wholeWord: false, isRegex: false }),
    '/api/search?q=a%20b%23%25&matchCase=true&wholeWord=false&isRegex=false'
  );
});

test('summarize reports matches and file count', () => {
  assert.equal(summarize({ results: [{}, {}], totalMatches: 5 }), '5 hasil di 2 file');
});

test('summarize flags truncated results', () => {
  assert.equal(summarize({ results: [{}, {}], totalMatches: 5, truncated: true }), '5 hasil di 2 file (hasil dipotong)');
});

test('summarize handles zero results', () => {
  assert.equal(summarize({ results: [], totalMatches: 0 }), 'Tidak ada hasil');
});

import { createViewStore } from '../src/features/global-search/logic.js';

test('createViewStore keeps query/toggles/results per workspace and resets on change', () => {
  const s = createViewStore({ q: '', opts: { matchCase: false }, result: null });
  assert.equal(s.get('/a').q, '');
  s.set('/a', { q: 'foo', opts: { matchCase: true }, result: { url: 'u', data: { results: [] } } });
  assert.equal(s.get('/a').q, 'foo');
  assert.equal(s.get('/a').opts.matchCase, true);
  assert.equal(s.get('/a').result.url, 'u');
  assert.equal(s.get('/b').q, '', 'other workspace starts empty');
  assert.equal(s.get('/a').q, '', 'switching back does not resurrect old state');
  s.set('/a', { q: 'x' });
  s.reset();
  assert.equal(s.get('/a').q, '');
});
