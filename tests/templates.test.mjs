import test from 'node:test';
import assert from 'node:assert/strict';
import { getTemplateForFile } from '../server/templates.js';

test('returns a string template for common file types', () => {
  for (const name of ['main.py', 'index.html', 'App.jsx', 'Main.java', 'main.go', 'notes.txt']) {
    assert.equal(typeof getTemplateForFile(name), 'string', name);
  }
});

test('tsx/jsx templates use the file name as component identifier', () => {
  assert.match(getTemplateForFile('Counter.jsx'), /Counter/);
});

test('html template is a document', () => {
  assert.match(getTemplateForFile('index.html').toLowerCase(), /<html/);
});
