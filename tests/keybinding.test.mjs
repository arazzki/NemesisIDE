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

test('shifted digit matches via e.code', () => {
  assert.equal(matchesKeybinding({ key: '(', code: 'Digit9', ctrlKey: true, shiftKey: true, metaKey: false, altKey: false }, 'ctrl+shift+9'), true);
});
test('shifted punctuation matches via e.code', () => {
  assert.equal(matchesKeybinding({ key: '?', code: 'Slash', ctrlKey: true, shiftKey: true, metaKey: false, altKey: false }, 'ctrl+shift+/'), true);
});
test('macOS option+letter matches via e.code', () => {
  assert.equal(matchesKeybinding({ key: 'π', code: 'KeyP', ctrlKey: false, shiftKey: false, metaKey: false, altKey: true }, 'alt+p'), true);
});
test('mismatching code still fails', () => {
  assert.equal(matchesKeybinding({ key: 'x', code: 'KeyX', ctrlKey: true, shiftKey: false, metaKey: false, altKey: false }, 'ctrl+p'), false);
});
