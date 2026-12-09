import test from 'node:test';
import assert from 'node:assert/strict';
import { getLanguageFromPath, getLanguageName } from '../src/utils/languageHelper.js';

test('maps extensions to Monaco languages', () => {
  const cases = { 'a.py': 'python', 'a.js': 'javascript', 'a.mjs': 'javascript', 'a.tsx': 'typescript', 'a.java': 'java', 'a.cpp': 'cpp' };
  for (const [file, lang] of Object.entries(cases)) assert.equal(getLanguageFromPath(file), lang, file);
});

test('is case-insensitive and tolerates paths', () => {
  assert.equal(getLanguageFromPath('src/Main.PY'), 'python');
});

test('falls back to plaintext for empty/unknown', () => {
  assert.equal(getLanguageFromPath(''), 'plaintext');
  assert.equal(getLanguageFromPath(undefined), 'plaintext');
  assert.equal(getLanguageFromPath('file.unknownext'), 'plaintext');
});

test('getLanguageName returns a non-empty label', () => {
  assert.ok(getLanguageName('a.py').length > 0);
});
