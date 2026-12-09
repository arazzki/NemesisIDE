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

// Layout safety: e.code is only a fallback when e.key is not an ASCII letter/digit.
const kev = (o) => ({ ctrlKey: false, shiftKey: false, metaKey: false, altKey: false, ...o });
test('Dvorak Ctrl+L (physical P) does not match ctrl+p', () => {
  assert.equal(matchesKeybinding(kev({ key: 'l', code: 'KeyP', ctrlKey: true }), 'ctrl+p'), false);
});
test('Dvorak Ctrl+I (physical G) does not match ctrl+g', () => {
  assert.equal(matchesKeybinding(kev({ key: 'i', code: 'KeyG', ctrlKey: true }), 'ctrl+g'), false);
});
test('Dvorak Ctrl+Shift+L (physical P) does not match ctrl+shift+p', () => {
  assert.equal(matchesKeybinding(kev({ key: 'L', code: 'KeyP', ctrlKey: true, shiftKey: true }), 'ctrl+shift+p'), false);
});
test('Dvorak Ctrl+P (physical R) matches ctrl+p by e.key', () => {
  assert.equal(matchesKeybinding(kev({ key: 'p', code: 'KeyR', ctrlKey: true }), 'ctrl+p'), true);
});
test('AZERTY Ctrl+Q (physical A) does not match ctrl+a', () => {
  assert.equal(matchesKeybinding(kev({ key: 'q', code: 'KeyA', ctrlKey: true }), 'ctrl+a'), false);
});
test('AZERTY unshifted digit key (& on Digit1) matches ctrl+1 via e.code', () => {
  assert.equal(matchesKeybinding(kev({ key: '&', code: 'Digit1', ctrlKey: true }), 'ctrl+1'), true);
});
test('Cyrillic Ctrl+з (physical P) matches ctrl+p via e.code', () => {
  assert.equal(matchesKeybinding(kev({ key: 'з', code: 'KeyP', ctrlKey: true }), 'ctrl+p'), true);
});
