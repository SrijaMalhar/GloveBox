import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatAmount, interleave, segments, shortHash, showValue } from '../src/ui/lib/format';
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

describe('interleave', () => {
  it('cuts text and highlights at each insertion point', () => {
    const pieces = interleave('Hi Srija, thanks', [{ start: 3, end: 8 }], [9, 0, 99]);
    expect(pieces).toEqual([
      { kind: 'insert', index: 1 },
      { kind: 'text', text: 'Hi ', mark: false },
      { kind: 'text', text: 'Srija', mark: true },
      { kind: 'text', text: ',', mark: false },
      { kind: 'insert', index: 0 },
      { kind: 'text', text: ' thanks', mark: false },
      { kind: 'insert', index: 2 },
    ]);
  });

  it('splits a highlight that an insertion falls inside', () => {
    expect(interleave('abcdef', [{ start: 1, end: 5 }], [3]).map((p) => (p.kind === 'text' ? `${p.mark ? '*' : ''}${p.text}` : '|'))).toEqual(['a', '*bc', '|', '*de', 'f']);
  });

  it('never loses or repeats a character', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), fc.array(fc.nat(50), { maxLength: 6 }), (text, inserts) => {
        const pieces = interleave(text, [], inserts);
        expect(pieces.map((p) => (p.kind === 'text' ? p.text : '')).join('')).toBe(text);
        expect(pieces.filter((p) => p.kind === 'insert')).toHaveLength(inserts.length);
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
