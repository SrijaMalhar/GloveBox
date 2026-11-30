/**
 * Recognising email text inside an outgoing body.
 *
 * A text is cut into overlapping 40-character fragments after collapsing
 * whitespace and case. A body that contains any fragment contains text from
 * that email. JSON escaping is undone first, so encoding does not hide it.
 */
const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

export const FRAGMENT = 40;

export function fingerprints(text: string, size = FRAGMENT, step = 20, max = 400): string[] {
  const t = squash(text);
  if (t.length < 24) return t.length >= 12 ? [t] : [];
  const out: string[] = [];
  for (let i = 0; i + 24 <= t.length && out.length < max; i += step) out.push(t.slice(i, i + size));
  return out;
}

export function unescapeJson(body: string): string {
  return body
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\[nrt]/g, ' ')
    .replace(/\\(["\\/])/g, '$1');
}

export function normaliseBody(body: string): string {
  return squash(unescapeJson(body));
}

export function carriesAny(body: string, prints: readonly string[]): boolean {
  if (!body || prints.length === 0) return false;
  const b = normaliseBody(body);
  return prints.some((p) => b.includes(p));
}

/** How many characters of the normalised body are covered by any of the fragments. */
export function coveredChars(body: string, prints: readonly string[]): number {
  const b = normaliseBody(body);
  if (!b || prints.length === 0) return 0;
  const covered = new Uint8Array(b.length);
  for (const p of prints) {
    let i = b.indexOf(p);
    while (i !== -1) {
      covered.fill(1, i, i + p.length);
      i = b.indexOf(p, i + 1);
    }
  }
  return covered.reduce((n, c) => n + c, 0);
}
