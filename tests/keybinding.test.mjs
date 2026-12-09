import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesKeybinding, normalizeKeybinding } from '../src/utils/keybinding.js';

const ev = (o) => ({ key: 'P', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });

test('matches ctrl+shift+p', () => {
  assert.equal(matchesKeybinding(ev({ ctrlKey: true, shiftKey: true }), 'ctrl+shift+p'), true);
});
test('meta satisfies ctrl', () => {
  assert.equal(matchesKeybinding(ev({ metaKey: true, shiftKey: true }), 'ctrl+shift+p'), true);
});
test('extra modifier fails', () => {
  assert.equal(matchesKeybinding(ev({ ctrlKey: true, shiftKey: true, altKey: true }), 'ctrl+shift+p'), false);
});
test('composing fails', () => {
  assert.equal(matchesKeybinding(ev({ ctrlKey: true, shiftKey: true, isComposing: true }), 'ctrl+shift+p'), false);
});
test('normalizeKeybinding orders modifiers', () => {
  assert.equal(normalizeKeybinding('Shift+Ctrl+P'), 'ctrl+shift+p');
});
