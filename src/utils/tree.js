export function flattenTree(tree) {
  const out = [];
  const walk = (nodes) => {
    for (const node of nodes || []) {
      if (node.type === 'file') out.push(node.path);
      else walk(node.children);
    }
  };
  walk(tree);
  return out;
}
