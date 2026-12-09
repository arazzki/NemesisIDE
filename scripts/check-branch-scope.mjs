import process from 'node:process';
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function isAllowedPath(featureId, p) {
  const f = p.split(String.fromCharCode(92)).join('/');
  if (f.startsWith(`src/features/${featureId}/`)) return true;
  if (f.startsWith('docs/superpowers/')) return true;
  if (f === `server/routes/${featureId}.js`) return true;
  if (f.startsWith(`server/routes/${featureId}-`) && f.endsWith('.js') && !f.slice(17).includes('/')) return true;
  if (f === `tests/${featureId}.test.mjs`) return true;
  return f.startsWith(`tests/${featureId}-`) && f.endsWith('.test.mjs') && !f.slice(6).includes('/');
}

function diffNames(range) {
  return execFileSync('git', ['diff', '--name-only', range], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').map((s) => s.trim()).filter(Boolean);
}

function changedFiles(baseRef) {
  if (baseRef) return diffNames(`${baseRef}...HEAD`);
  try {
    return diffNames('origin/main...HEAD');
  } catch {
    return diffNames('main...HEAD');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [featureId, baseRef] = process.argv.slice(2);
  if (!featureId) {
    console.error('Usage: node scripts/check-branch-scope.mjs <featureId> [baseRef]');
    process.exit(2);
  }
  const bad = changedFiles(baseRef).filter((f) => !isAllowedPath(featureId, f));
  if (bad.length) {
    console.error(`Files outside the scope of feature "${featureId}":`);
    for (const f of bad) console.error(`  ${f}`);
    process.exit(1);
  }
  console.log(`Branch scope OK for "${featureId}".`);
}
