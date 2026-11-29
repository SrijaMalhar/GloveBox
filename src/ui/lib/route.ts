export interface Route {
  page: string;
  /** Optional item, e.g. the email id in #/inbox/e03. */
  id: string | null;
  /** Evidence ranges to highlight, from ?s=start-end,start-end. */
  spans: Array<{ start: number; end: number }>;
  /** A request to run straight away, from ?q=, e.g. #/ask?q=Give%20me%20my%20morning%20brief. */
  q: string | null;
}

/** Parses the hash route, e.g. "inbox/e03?s=120-158". */
export function parseRoute(raw: string): Route {
  const [path = '', query = ''] = raw.replace(/^#?\/?/, '').split('?');
  const [page, id] = path.split('/');
  const params = new URLSearchParams(query);
  const spans = (params.get('s') ?? '')
    .split(',')
    .map((p) => p.split('-').map(Number))
    .filter((p): p is [number, number] => p.length === 2 && p.every((n) => Number.isInteger(n) && n >= 0) && p[1]! > p[0]!)
    .map(([start, end]) => ({ start, end }));
  return { page: page || 'home', id: id || null, spans, q: params.get('q')?.trim() || null };
}

/** Builds the route that opens an email with its evidence highlighted. */
export function evidenceRoute(messageId: string, spans: Array<{ start: number; end: number }> = []): string {
  const s = spans.map((x) => `${x.start}-${x.end}`).join(',');
  return `inbox/${messageId}${s ? `?s=${s}` : ''}`;
}

/** Builds the route that opens Ask and runs a request. */
export function askRoute(request: string): string {
  return `ask?q=${encodeURIComponent(request)}`;
}
