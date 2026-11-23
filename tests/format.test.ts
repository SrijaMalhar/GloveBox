import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatAmount, segments, shortHash, showValue } from '../src/ui/lib/format';
import { plannerLabel, value } from '../src/core/labels';

describe('segments', () => {
  it('marks the requested range', () => {
    expect(segments('pay INV-2291 today', [{ start: 4, end: 12 }])).toEqual([
      { text: 'pay ', mark: false },
      { text: 'INV-2291', mark: true },
      { text: ' today', mark: false },
    ]);
  });

  it('merges overlapping and unsorted ranges', () => {
    const s = segments('abcdefghij', [
      { start: 6, end: 8 },
      { start: 1, end: 4 },
      { start: 3, end: 5 },
    ]);
    expect(s.filter((x) => x.mark).map((x) => x.text)).toEqual(['bcde', 'gh']);
  });

  it('clamps ranges that run past the text', () => {
    expect(segments('abc', [{ start: -2, end: 99 }])).toEqual([{ text: 'abc', mark: true }]);
  });

  it('always reassembles to the original text', () => {
    fc.assert(
      fc.property(fc.string(), fc.array(fc.tuple(fc.integer({ min: -5, max: 60 }), fc.integer({ min: -5, max: 60 }))), (text, pairs) => {
        const joined = segments(text, pairs.map(([start, end]) => ({ start, end }))).map((s) => s.text).join('');
        expect(joined).toBe(text);
      }),
    );
  });
});

describe('formatting', () => {
  it('formats rupee amounts with Indian grouping', () => {
    expect(formatAmount('42500')).toBe('₹42,500.00');
    expect(formatAmount(1250000)).toBe('₹12,50,000.00');
  });

  it('leaves non-numbers alone', () => {
    expect(formatAmount('')).toBe('');
  });

  it('shortens hashes', () => {
    expect(shortHash('a'.repeat(64), 8)).toBe('aaaaaaaa…');
  });

  it('shows record references by subject', () => {
    const v = value({ email: { subject: 'Invoice', from: { address: 'billing@acmesupplies.example' } } }, plannerLabel());
    expect(showValue(v)).toBe('"Invoice" from billing@acmesupplies.example');
    expect(showValue(undefined)).toBe('(none)');
  });
});
