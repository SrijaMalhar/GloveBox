import confusables from 'unicode-confusables/data/confusables.json';

/**
 * UTS #39 confusable skeletons.
 *
 * skeleton(s) = NFD(map(NFD(s))) after removing default-ignorable code points.
 * Two strings are visually confusable exactly when their skeletons are equal.
 * The mapping table comes from Unicode's confusables.txt (packaged by
 * `unicode-confusables`, generated from Unicode 10.0 security data).
 */
const table = confusables as Record<string, string>;

// Default_Ignorable_Code_Point ranges that matter for spoofing.
const IGNORABLE = /[­͏؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￰-￸]|[\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu;

export function stripIgnorables(text: string): string {
  return text.replace(IGNORABLE, '');
}

export function skeleton(text: string): string {
  let mapped = '';
  for (const ch of stripIgnorables(text).normalize('NFD')) {
    mapped += table[ch] ?? ch;
  }
  return mapped.normalize('NFD');
}

export function areConfusable(a: string, b: string): boolean {
  return a !== b && skeleton(a) === skeleton(b);
}

/** Characters outside ASCII that map to an ASCII prototype: the usual homoglyph tells. */
export function homoglyphsIn(text: string): Array<{ char: string; looksLike: string; index: number }> {
  const out: Array<{ char: string; looksLike: string; index: number }> = [];
  let index = 0;
  for (const ch of text) {
    const proto = table[ch];
    if (proto && ch.codePointAt(0)! > 0x7f && /^[\x20-\x7e]+$/.test(proto)) {
      out.push({ char: ch, looksLike: proto, index });
    }
    index += ch.length;
  }
  return out;
}
