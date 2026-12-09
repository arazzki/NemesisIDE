import test from 'node:test';
import assert from 'node:assert/strict';
import { tabsSignature, createOverlayStack, shouldDispatchCommand } from '../src/features/hostLogic.js';

const tab = (path, isDirty = false, content = '') => ({ path, name: path, content, originalContent: '', isDirty });

test('tabsSignature ignores content changes', () => {
  const a = tabsSignature([tab('a.js', true, 'x')], 'a.js');
  const b = tabsSignature([tab('a.js', true, 'xy')], 'a.js');
  assert.equal(a, b);
});
test('tabsSignature changes with dirty flag, paths, order and active tab', () => {
  const base = tabsSignature([tab('a.js'), tab('b.js')], 'a.js');
  assert.notEqual(base, tabsSignature([tab('a.js', true), tab('b.js')], 'a.js'));
  assert.notEqual(base, tabsSignature([tab('a.js')], 'a.js'));
  assert.notEqual(base, tabsSignature([tab('b.js'), tab('a.js')], 'a.js'));
  assert.notEqual(base, tabsSignature([tab('a.js'), tab('b.js')], 'b.js'));
  assert.notEqual(tabsSignature([], null), tabsSignature([tab('a.js')], null));
});
test('tabsSignature tolerates missing input', () => {
  assert.equal(typeof tabsSignature(undefined, undefined), 'string');
});

test('overlay stack: opening one closes the others', () => {
  const closed = [];
  const s = createOverlayStack();
  s.open('a', () => closed.push('a'));
  s.open('b', () => closed.push('b'));
  assert.deepEqual(closed, ['a']);
  assert.equal(s.top().id, 'b');
  assert.equal(s.size(), 1);
});
test('overlay stack: re-opening the same id does not close it', () => {
  const closed = [];
  const s = createOverlayStack();
  s.open('a', () => closed.push('a'));
  s.open('a', () => closed.push('a2'));
  assert.deepEqual(closed, []);
  assert.equal(s.size(), 1);
});
test('overlay stack: close removes only that id; closeTop closes the topmost', () => {
  const closed = [];
  const s = createOverlayStack();
  s.open('a', () => closed.push('a'));
  s.close('zzz');
  assert.equal(s.size(), 1);
  assert.equal(s.closeTop(), true);
  assert.deepEqual(closed, ['a']);
  assert.equal(s.size(), 0);
  assert.equal(s.closeTop(), false);
  assert.equal(s.top(), null);
});
test('overlay stack: notifies onOpen listener with the id', () => {
  const seen = [];
  const s = createOverlayStack((id) => seen.push(id));
  s.open('x', () => {});
  assert.deepEqual(seen, ['x']);
});
test('overlay stack: a throwing close callback does not break opening', () => {
  const s = createOverlayStack();
  s.open('a', () => { throw new Error('boom'); });
  s.open('b', () => {});
  assert.equal(s.top().id, 'b');
});

test('shouldDispatchCommand: runs any command when no modal is open', () => {
  assert.equal(shouldDispatchCommand({ id: 'x' }, false), true);
});
test('shouldDispatchCommand: blocks commands while a modal is open unless allowInModal', () => {
  assert.equal(shouldDispatchCommand({ id: 'editor.gotoLine' }, true), false);
  assert.equal(shouldDispatchCommand({ id: 'palette.open', allowInModal: true }, true), true);
});

test('overlay stack: close callbacks receive the reason (superseded / escape)', () => {
  const reasons = [];
  const s = createOverlayStack();
  s.open('a', (r) => reasons.push(`a:${r}`));
  s.open('b', (r) => reasons.push(`b:${r}`));
  s.closeTop();
  assert.deepEqual(reasons, ['a:superseded', 'b:escape']);
});
