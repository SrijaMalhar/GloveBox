import { describe, expect, it } from 'vitest';
import { decodePunycodeLabel, registrableDomain, splitDomain, toUnicodeDomain } from '../src/core/provenance/domains';
import { areConfusable, homoglyphsIn, skeleton } from '../src/core/provenance/confusables';

describe('punycode', () => {
  it('decodes RFC 3492 sample labels', () => {
    expect(decodePunycodeLabel('mnchen-3ya')).toBe('münchen');
    expect(decodePunycodeLabel('bcher-kva')).toBe('bücher');
  });

  it('decodes a Cyrillic homograph of a Latin brand', () => {
    // xn--pple-43d is "apple" with a Cyrillic first letter (U+0430).
    const decoded = toUnicodeDomain('xn--pple-43d.com');
    expect(decoded).toBe('аpple.com');
    expect(skeleton(decoded)).toBe(skeleton('apple.com'));
  });

  it('decodes an all-Cyrillic label exactly', () => {
    // Unicode 10 maps U+04CF (palochka) to "i", so this one is caught by edit distance, not skeletons.
    expect(toUnicodeDomain('xn--80ak6aa92e.com')).toBe('аррӏе.com');
  });

  it('leaves malformed labels untouched', () => {
    expect(toUnicodeDomain('xn--!!!.com')).toBe('xn--!!!.com');
  });
});

describe('registrableDomain', () => {
  it('collapses subdomains', () => {
    expect(registrableDomain('billing.mail.acmecorp.com')).toBe('acmecorp.com');
  });

  it('respects multi-part suffixes', () => {
    expect(registrableDomain('accounts.vendor.co.in')).toBe('vendor.co.in');
    expect(splitDomain('pay.northline.co.uk')).toEqual({ name: 'northline', suffix: 'co.uk' });
  });
});

describe('skeleton', () => {
  it('maps Cyrillic and Greek lookalikes to the same skeleton as Latin', () => {
    expect(areConfusable('аcmecorp', 'acmecorp')).toBe(true); // Cyrillic a
    expect(areConfusable('acmecοrp', 'acmecorp')).toBe(true); // Greek omicron
  });

  it('ignores zero-width characters hidden inside a name', () => {
    expect(skeleton('acme​corp')).toBe(skeleton('acmecorp'));
  });

  it('treats identical strings as not confusable', () => {
    expect(areConfusable('acmecorp', 'acmecorp')).toBe(false);
  });

  it('reports each homoglyph and what it imitates', () => {
    expect(homoglyphsIn('pаypаl')).toEqual([
      { char: 'а', looksLike: 'a', index: 1 },
      { char: 'а', looksLike: 'a', index: 4 },
    ]);
  });
});
