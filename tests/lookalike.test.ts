import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { editDistance, findLookalike } from '../src/core/provenance/lookalike';

const known = ['acmecorp.com', 'northline.co.uk', 'gmail.com'];

describe('editDistance', () => {
  it('counts transpositions as one edit', () => {
    expect(editDistance('acmecorp', 'acmecopr')).toBe(1);
  });

  it('is zero only for equal strings', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        expect(editDistance(a, b) === 0).toBe(a === b);
      }),
    );
  });

  it('is symmetric', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.string({ maxLength: 12 }), (a, b) => {
        expect(editDistance(a, b)).toBe(editDistance(b, a));
      }),
    );
  });
});

describe('findLookalike', () => {
  it('ignores the real domain and its subdomains', () => {
    expect(findLookalike('acmecorp.com', known)).toBeNull();
    expect(findLookalike('billing.acmecorp.com', known)).toBeNull();
  });

  it('catches Cyrillic homoglyphs', () => {
    expect(findLookalike('аcmecorp.com', known)).toMatchObject({ kind: 'homoglyph', target: 'acmecorp.com' });
  });

  it('catches punycode-encoded homoglyphs', () => {
    // Node's url.domainToASCII('аcmecorp.com') === 'xn--cmecorp-1fg.com'
    expect(findLookalike('xn--cmecorp-1fg.com', known)).toMatchObject({ kind: 'homoglyph', target: 'acmecorp.com' });
  });

  it('catches digit substitutions and single typos', () => {
    expect(findLookalike('acme-c0rp.com', known)?.target).toBe('acmecorp.com');
    expect(findLookalike('acmecorrp.com', known)).toMatchObject({ kind: 'typo' });
  });

  it('catches suffix swaps and service-word combos', () => {
    expect(findLookalike('acmecorp.co', known)).toMatchObject({ kind: 'suffix_swap' });
    expect(findLookalike('acmecorp-billing.com', known)).toMatchObject({ kind: 'combo' });
  });

  it('does not flag unrelated domains', () => {
    expect(findLookalike('figma.com', known)).toBeNull();
    expect(findLookalike('stripe.com', known)).toBeNull();
  });
});
