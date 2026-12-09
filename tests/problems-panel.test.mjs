import test from 'node:test';
import assert from 'node:assert/strict';
import { countBySeverity, markerToPath, groupMarkers, shouldRestoreEditorFocus } from '../src/features/problems-panel/logic.js';

test('countBySeverity counts a mixed array', () => {
  const markers = [{ severity: 8 }, { severity: 8 }, { severity: 4 }, { severity: 2 }, { severity: 4 }, { severity: 8 }];
  assert.deepEqual(countBySeverity(markers), { errors: 3, warnings: 2, infos: 1 });
});

test('countBySeverity ignores hints', () => {
  assert.deepEqual(countBySeverity([{ severity: 1 }, { severity: 1 }, { severity: 8 }]), { errors: 1, warnings: 0, infos: 0 });
});

test('countBySeverity of [] is zeros', () => {
  assert.deepEqual(countBySeverity([]), { errors: 0, warnings: 0, infos: 0 });
});

test('markerToPath strips one leading slash', () => {
  assert.equal(markerToPath('/src/a.js'), 'src/a.js');
  assert.equal(markerToPath('src/a.js'), 'src/a.js');
  assert.equal(markerToPath('//src/a.js'), '/src/a.js');
});

test('markerToPath tolerates a file:// prefix and percent-encoding', () => {
  assert.equal(markerToPath('file:///src/a.js'), 'src/a.js');
  assert.equal(markerToPath('/src/my%20file.js'), 'src/my file.js');
});

const mk = (path, severity, line = 1) => ({ resource: { path }, severity, startLineNumber: line, startColumn: 2, message: 'm' });

test('groupMarkers drops hints, groups by file, errors first, then caps', () => {
  const markers = [mk('/b.js', 4), mk('/a.js', 8, 5), mk('/a.js', 1), mk('/a.js', 4, 2), mk('/b.js', 8)];
  const { groups, total, hidden } = groupMarkers(markers);
  assert.equal(total, 4);
  assert.equal(hidden, 0);
  assert.deepEqual(groups.map((g) => g.path), ['a.js', 'b.js']);
  assert.deepEqual(groups[0].items.map((i) => i.line), [5, 2]);
  assert.equal(groups[0].items[0].column, 2);
});

test('groupMarkers caps rendered entries and reports hidden', () => {
  const markers = Array.from({ length: 7 }, (_, i) => mk('/a.js', 8, i + 1));
  const { groups, total, hidden } = groupMarkers(markers, 5);
  assert.equal(total, 7);
  assert.equal(hidden, 2);
  assert.equal(groups[0].items.length, 5);
});

test('shouldRestoreEditorFocus only on escape/outside when focus is lost', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'escape', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'outside', activeElementIsBodyOrPalette: true }), true);
  assert.equal(shouldRestoreEditorFocus({ reason: 'outside', activeElementIsBodyOrPalette: false }), false);
  assert.equal(shouldRestoreEditorFocus({ reason: 'run', activeElementIsBodyOrPalette: true }), false);
});

import { severityClass } from '../src/features/problems-panel/logic.js';

test('severityClass maps severities to Tailwind classes (info has none)', () => {
  assert.equal(severityClass(8), 'text-red-500');
  assert.equal(severityClass(4), 'text-amber-500');
  assert.equal(severityClass(2), '');
});

test('shouldRestoreEditorFocus does not steal focus when superseded by another overlay', () => {
  assert.equal(shouldRestoreEditorFocus({ reason: 'superseded', activeElementIsBodyOrPalette: true }), false);
});
