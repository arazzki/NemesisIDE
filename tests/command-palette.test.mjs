import test from 'node:test';
import assert from 'node:assert/strict';
import { rankCommands, shouldRestoreEditorFocus } from '../src/features/command-palette/logic.js';

test('empty query excludes hidden commands and preserves order', () => {
  const cmds = [
    { id: 'a', title: 'Zeta' },
    { id: 'b', title: 'Rahasia', hidden: true },
    { id: 'c', title: 'Alpha' }
  ];
  assert.deepEqual(rankCommands('', cmds).map((c) => c.id), ['a', 'c']);
});

test('fuzzy query ranks best match first and drops non-matches', () => {
  const cmds = [{ id: 's', title: 'Simpan Semua' }, { id: 'f', title: 'Save File' }, { id: 'x', title: 'Tutup' }];
  assert.deepEqual(rankCommands('sav', cmds).map((c) => c.id), ['f']);
  assert.deepEqual(rankCommands('s', cmds).map((c) => c.id)[0], 's');
});

test('hidden commands are dropped for non-empty queries too', () => {
  assert.deepEqual(rankCommands('sav', [{ id: 'h', title: 'Save', hidden: true }]), []);
});

test('shouldRestoreEditorFocus restores only on escape/outside when focus is free', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'escape', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'outside', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'run', activeElementIsBodyOrPalette: true }), false);
  assert.equal(shouldRestoreEditorFocus({ reason: 'escape', activeElementIsBodyOrPalette: false }), false);
});

test('shouldRestoreEditorFocus does not steal focus when superseded by another overlay', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'superseded', activeElementIsBodyOrPalette: true }), false);
});
