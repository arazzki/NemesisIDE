export function buildSearchUrl({ q, matchCase, wholeWord, isRegex }) {
  return `/api/search?q=${encodeURIComponent(q)}&matchCase=${!!matchCase}&wholeWord=${!!wholeWord}&isRegex=${!!isRegex}`;
}

export function summarize(res) {
  const files = res.results.length;
  if (!files || !res.totalMatches) return 'Tidak ada hasil';
  return `${res.totalMatches} hasil di ${files} file${res.truncated ? ' (hasil dipotong)' : ''}`;
}
