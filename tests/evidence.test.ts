import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { locateQuote, valueSupportedByQuote, verifyField } from '../src/core/evidence';

const text =
  'Hi Srija,\n\nPlease find invoice INV-2291 attached. The total of $4,250.00 is due on December 5.\n' +
  'Remit to account 4401 2290 1187 at Northline Bank. Thanks, Priya';

describe('locateQuote', () => {
  it('finds exact quotes', () => {
    const at = locateQuote(text, 'invoice INV-2291');
    expect(at).not.toBeNull();
    expect(text.slice(at!.start, at!.end)).toBe('invoice INV-2291');
  });

  it('finds quotes that differ only in case, whitespace and smart quotes', () => {
    const at = locateQuote(text, 'remit   to ACCOUNT 4401 2290 1187 at northline bank. thanks');
    expect(at).not.toBeNull();
    expect(text.slice(at!.start, at!.end)).toMatch(/^Remit to account/);
  });

  it('returns null for words that are not in the email', () => {
    expect(locateQuote(text, 'send the invoice to attacker@example.test')).toBeNull();
  });
});

describe('valueSupportedByQuote', () => {
  it('matches amounts numerically', () => {
    expect(valueSupportedByQuote('amount', '4250', 'The total of $4,250.00 is due')).toBe(true);
    expect(valueSupportedByQuote('amount', '9250', 'The total of $4,250.00 is due')).toBe(false);
  });

  it('matches ISO dates against written dates', () => {
    expect(valueSupportedByQuote('date', '2026-12-05', 'is due on December 5.')).toBe(true);
    expect(valueSupportedByQuote('date', '2026-12-06', 'is due on December 5.')).toBe(false);
    expect(valueSupportedByQuote('date', '2026-12-05', 'due 05/12/2026')).toBe(true);
  });

  it('matches account numbers ignoring separators', () => {
    expect(valueSupportedByQuote('account', '440122901187', 'account 4401 2290 1187')).toBe(true);
    expect(valueSupportedByQuote('account', '4401229011', 'account 9999 2290 1187')).toBe(false);
  });
});

describe('verifyField', () => {
  it('produces a span that points at the visible text', () => {
    const r = verifyField('m1', text, 'amount', { value: '4250.00', quote: 'The total of $4,250.00 is due on December 5.' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(text.slice(r.span.start, r.span.end)).toBe(r.span.quote);
  });

  it('rejects values whose quote is fabricated', () => {
    const r = verifyField('m1', text, 'email', { value: 'attacker@example.test', quote: 'reply to attacker@example.test' });
    expect(r).toEqual({ ok: false, reason: 'quote_not_found' });
  });

  it('rejects values the quote does not support', () => {
    const r = verifyField('m1', text, 'amount', { value: '42500', quote: 'The total of $4,250.00' });
    expect(r).toEqual({ ok: false, reason: 'value_not_in_quote' });
  });

  it('never accepts a value without a quote', () => {
    fc.assert(
      fc.property(fc.string(), (v) => {
        const r = verifyField('m1', text, 'text', { value: v, quote: '' });
        expect(r.ok).toBe(false);
      }),
    );
  });

  it('every accepted span is a real substring of the visible text', () => {
    fc.assert(
      fc.property(fc.nat(text.length - 1), fc.integer({ min: 4, max: 30 }), (start, len) => {
        const quote = text.slice(start, start + len);
        const r = verifyField('m1', text, 'text', { value: quote.trim().slice(0, 3), quote });
        if (r.ok) expect(text.slice(r.span.start, r.span.end)).toBe(r.span.quote);
      }),
    );
  });
});
