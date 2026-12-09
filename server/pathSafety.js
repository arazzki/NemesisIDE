import fs from 'fs';
import path from 'path';

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Resolve the nearest existing ancestor through symlinks so a link inside the
// workspace cannot point outside of it.
function realpathOfExistingAncestor(p) {
  let cur = p;
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) return cur;
    cur = parent;
  }
  return fs.realpathSync(cur);
}

/**
 * Resolve `relativePath` against `root`, throwing if the result escapes it.
 * Handles "..", absolute paths, sibling-prefix dirs (root + "-evil") and symlinks.
 */
export function resolveInside(root, relativePath) {
  const rootResolved = path.resolve(root);
  const target = path.resolve(rootResolved, relativePath || '');
  if (!isInside(rootResolved, target)) {
    throw new Error('Access denied: path outside workspace.');
  }
  let realRoot;
  try { realRoot = fs.realpathSync(rootResolved); } catch { realRoot = rootResolved; }
  if (!isInside(realRoot, realpathOfExistingAncestor(target))) {
    throw new Error('Access denied: path outside workspace.');
  }
  return target;
}
