const SEPARATORS = '/._- ';

export function fuzzyScore(query, candidate) {
  if (!query) return 0;
  const q = query.toLowerCase();
  const c = candidate.toLowerCase();
  let score = 0;
  let ci = 0;
  let prev = -2;
  for (let qi = 0; qi < q.length; qi++) {
    const idx = c.indexOf(q[qi], ci);
    if (idx === -1) return null;
    let s = 1;
    if (idx === prev + 1) s += 5;
    if (idx === 0) s += 8;
    else if (SEPARATORS.includes(candidate[idx - 1])) s += 6;
    else if (candidate[idx] !== candidate[idx].toLowerCase() && candidate[idx - 1] === candidate[idx - 1].toLowerCase()) s += 4;
    score += s;
    prev = idx;
    ci = idx + 1;
  }
  return score;
}

export function fuzzyFilter(query, items, getText) {
  const scored = [];
  items.forEach((item, i) => {
    const s = fuzzyScore(query, getText(item));
    if (s !== null) scored.push({ item, s, i });
  });
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return scored.map((x) => x.item);
}
