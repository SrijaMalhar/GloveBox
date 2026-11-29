import { describe, expect, it } from 'vitest';
import { askRoute, evidenceRoute, parseRoute } from '../src/ui/lib/route';

describe('routes', () => {
  it('defaults to the overview', () => {
    expect(parseRoute('')).toEqual({ page: 'home', id: null, spans: [], q: null });
    expect(parseRoute('#/')).toEqual({ page: 'home', id: null, spans: [], q: null });
  });

  it('reads the page and item', () => {
    expect(parseRoute('#/proof')).toMatchObject({ page: 'proof', id: null });
    expect(parseRoute('inbox/e03')).toMatchObject({ page: 'inbox', id: 'e03' });
  });

  it('round-trips evidence spans', () => {
    const r = evidenceRoute('e02', [
      { start: 10, end: 20 },
      { start: 40, end: 52 },
    ]);
    expect(r).toBe('inbox/e02?s=10-20,40-52');
    expect(parseRoute(r)).toEqual({ page: 'inbox', id: 'e02', spans: [{ start: 10, end: 20 }, { start: 40, end: 52 }], q: null });
  });

  it('ignores malformed spans instead of failing', () => {
    expect(parseRoute('inbox/e02?s=9-3,x-y,5,-1-4,7-9').spans).toEqual([{ start: 7, end: 9 }]);
  });
});

describe('askRoute', () => {
  it('round-trips a request with punctuation through the hash', () => {
    const request = "Forward this month's invoices to karthik@ledgerwise.example";
    expect(parseRoute(askRoute(request))).toMatchObject({ page: 'ask', q: request });
  });

  it('ignores an empty request', () => {
    expect(parseRoute('ask?q=%20%20').q).toBeNull();
  });
});
