import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore } from '../src/ui/lib/fuzzy';

describe('fuzzyScore', () => {
  it('needs every query character, in order', () => {
    expect(fuzzyScore('shd', 'BEC Shield')).not.toBeNull();
    expect(fuzzyScore('dhs', 'BEC Shield')).toBeNull();
  });

  it('treats an empty query as a match for everything', () => {
    expect(fuzzyScore('  ', 'anything')).toBe(0);
  });

  it('ranks substrings, then word starts, then scattered letters', () => {
    const substring = fuzzyScore('shield', 'BEC Shield')!;
    const initials = fuzzyScore('bs', 'BEC Shield')!;
    const scattered = fuzzyScore('bs', 'Morning brief, sent')!;
    expect(substring).toBeGreaterThan(initials);
    expect(initials).toBeGreaterThan(scattered);
  });
});

describe('fuzzyFilter', () => {
  const pages = ['Inbox', 'Ask', 'BEC Shield', 'Requests', 'Proof Mode', 'Scorecard', 'Arena', 'Status'];

  it('puts the closest match first', () => {
    expect(fuzzyFilter(pages, 'bec', (p) => p)[0]).toBe('BEC Shield');
    expect(fuzzyFilter(pages, 'pro', (p) => p)[0]).toBe('Proof Mode');
  });

  it('keeps the original order when nothing is typed', () => {
    expect(fuzzyFilter(pages, '', (p) => p)).toEqual(pages);
  });

  it('drops items that do not match', () => {
    expect(fuzzyFilter(pages, 'zzz', (p) => p)).toEqual([]);
  });
});
