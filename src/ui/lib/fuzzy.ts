/**
 * Scores how well a query matches a piece of text, or returns null when it
 * does not match at all. Every query character must appear in order. Runs of
 * consecutive characters and matches at the start of a word score higher, so
 * "bec" ranks "BEC Shield" above "Remote Config".
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();

  // A plain substring is always the best kind of match.
  const at = t.indexOf(q);
  if (at >= 0) return 1000 - at + (at === 0 || /\W/.test(t[at - 1]!) ? 200 : 0);

  let score = 0;
  let run = 0;
  let from = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    const i = t.indexOf(ch, from);
    if (i < 0) return null;
    run = i === from && from > 0 ? run + 1 : 0;
    const wordStart = i === 0 || /\W/.test(t[i - 1]!);
    score += 10 + run * 15 + (wordStart ? 25 : 0) - Math.min(i - from, 20);
    from = i + 1;
  }
  // Letters scattered across a long hint are noise, not a match.
  return score >= q.replace(/ /g, '').length * 18 ? score : null;
}

/** Items whose text matches the query, best first; ties keep their original order. */
export function fuzzyFilter<T>(items: readonly T[], query: string, text: (item: T) => string): T[] {
  if (!query.trim()) return [...items];
  return items
    .map((item, index) => ({ item, index, score: fuzzyScore(query, text(item)) }))
    .filter((x): x is { item: T; index: number; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.item);
}
