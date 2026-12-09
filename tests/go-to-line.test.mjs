import test from 'node:test';
import assert from 'node:assert/strict';
import mod from '../src/features/go-to-line/index.js';

const cmd = mod.commands[0];

test('declares the gotoLine command', () => {
  assert.equal(mod.id, 'go-to-line');
  assert.equal(mod.commands.length, 1);
  assert.equal(cmd.id, 'editor.gotoLine');
  assert.equal(cmd.title, 'Pergi ke Baris…');
  assert.equal(cmd.keybinding, 'ctrl+g');
});

test('run without an editor resolves without throwing', async () => {
  await assert.doesNotReject(async () => cmd.run({ getEditor: () => null }));
});

test('run focuses the editor then runs the gotoLine action once', async () => {
  const calls = [];
  const editor = {
    focus: () => calls.push('focus'),
    getAction: (id) => {
      calls.push(`getAction:${id}`);
      return { run: () => calls.push('run') };
    },
  };
  await cmd.run({ getEditor: () => editor });
  assert.deepEqual(calls, ['focus', 'getAction:editor.action.gotoLine', 'run']);
});

test('run tolerates a missing action', async () => {
  const editor = { focus() {}, getAction: () => null };
  await assert.doesNotReject(async () => cmd.run({ getEditor: () => editor }));
});

import { shouldDispatchCommand } from '../src/features/hostLogic.js';

test('Ctrl+G is not dispatched while a modal overlay is open (would focus the editor underneath)', () => {
  assert.equal(!!cmd.allowInModal, false);
  assert.equal(shouldDispatchCommand(cmd, true), false);
  assert.equal(shouldDispatchCommand(cmd, false), true);
});
