import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRegistry } from '../src/features/registry.js';

const Cmp = () => null;
const run = () => {};

test('merges contributions and sorts status items', () => {
  const r = buildRegistry([
    { id: 'a', commands: [{ id: 'a.x', title: 'A', run }], sidebarViews: [{ id: 'va', title: 'VA', icon: Cmp, component: Cmp }],
      statusItems: [{ id: 's1', align: 'right', priority: 1, component: Cmp }, { id: 's2', align: 'left', priority: 5, component: Cmp }],
      overlays: [Cmp], onReady: run },
    { id: 'b', commands: [{ id: 'b.x', title: 'B', run }], sidebarViews: [{ id: 'vb', title: 'VB', icon: Cmp, component: Cmp }],
      statusItems: [{ id: 's3', align: 'left', priority: 2, component: Cmp }] },
  ]);
  assert.equal(r.commands.length, 2);
  assert.equal(r.sidebarViews.length, 2);
  assert.equal(r.overlays.length, 1);
  assert.equal(r.onReadyHooks.length, 1);
  assert.deepEqual(r.statusItems.map((s) => s.id), ['s3', 's2', 's1']);
});

test('duplicate command id throws', () => {
  assert.throws(() => buildRegistry([
    { id: 'a', commands: [{ id: 'x', title: 'X', run }] },
    { id: 'b', commands: [{ id: 'x', title: 'X', run }] },
  ]), /Duplicate command id: x/);
});

test('duplicate normalized keybinding throws', () => {
  assert.throws(() => buildRegistry([
    { id: 'a', commands: [{ id: 'x', title: 'X', keybinding: 'Ctrl+P', run }, { id: 'y', title: 'Y', keybinding: 'ctrl+p', run }] },
  ]), /Duplicate keybinding: ctrl\+p/);
});

test('duplicate sidebar view id and missing id throw', () => {
  const v = { id: 'v', title: 'V', icon: Cmp, component: Cmp };
  assert.throws(() => buildRegistry([{ id: 'a', sidebarViews: [v] }, { id: 'b', sidebarViews: [v] }]), /Duplicate sidebar view id/);
  assert.throws(() => buildRegistry([{ commands: [] }]), /missing id/);
});

test('empty input gives empty registry', () => {
  const r = buildRegistry([]);
  assert.deepEqual(r, { commands: [], sidebarViews: [], statusItems: [], overlays: [], onReadyHooks: [] });
});
