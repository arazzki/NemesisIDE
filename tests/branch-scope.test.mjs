import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedPath } from '../scripts/check-branch-scope.mjs';

test('allows a feature\'s own paths', () => {
  for (const p of [
    'src/features/git-panel/x.jsx',
    'server/routes/git-panel.js',
    'server/routes/git-panel-ops.js',
    'tests/git-panel.test.mjs',
    'tests/git-panel-ops.test.mjs',
    'docs/superpowers/plans/x.md',
  ]) assert.equal(isAllowedPath('git-panel', p), true, p);
});

test('rejects shared and other-feature paths', () => {
  for (const p of ['src/App.jsx', 'package.json', 'src/features/other/x.js', 'server/routes/git-panelx.js'])
    assert.equal(isAllowedPath('git-panel', p), false, p);
});
