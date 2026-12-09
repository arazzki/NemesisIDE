import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadRoutes } from '../server/routes/loader.js';

test('loadRoutes registers default exports and skips helpers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'routes-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.js'), 'export default function (app, ctx) { app.calls.push(ctx); }\n');
    fs.writeFileSync(path.join(dir, 'helper.js'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(dir, 'loader.js'), 'throw new Error("must not load");\n');
    const app = { calls: [] };
    const ctx = { tag: 1 };
    const loaded = await loadRoutes(app, ctx, dir);
    assert.deepEqual(loaded, ['a.js']);
    assert.deepEqual(app.calls, [ctx]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('loadRoutes returns [] for a missing dir', async () => {
  assert.deepEqual(await loadRoutes({}, {}, path.join(os.tmpdir(), 'nope-does-not-exist-xyz')), []);
});

test('loadRoutes continues when one route throws', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'routes-'));
  try {
    fs.writeFileSync(path.join(dir, 'bad.js'), 'export default function () { throw new Error("boom"); }\n');
    fs.writeFileSync(path.join(dir, 'good.js'), 'export default function (app) { app.ok = true; }\n');
    const app = {};
    const orig = console.error;
    console.error = () => {};
    let loaded;
    try { loaded = await loadRoutes(app, {}, dir); } finally { console.error = orig; }
    assert.deepEqual(loaded, ['good.js']);
    assert.equal(app.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
