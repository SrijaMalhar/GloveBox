import { splitDomain } from './domains';
import { domainSkeleton, editDistance } from './lookalike';

/**
 * Generates the domains an attacker would register to impersonate a real one,
 * the same families dnstwist and URLCrazy produce. The Lookalike Radar runs
 * each one through `findLookalike` to show which are caught by name alone.
 *
 * Nothing here is a security boundary: a domain that is not flagged is still
 * an unknown sender, and unknown senders can never steer an action.
 */
export type Technique =
  | 'homoglyph'
  | 'look_alike_letters'
  | 'omission'
  | 'repetition'
  | 'transposition'
  | 'neighbour_key'
  | 'vowel_swap'
  | 'hyphenation'
  | 'combo_word'
  | 'suffix_swap'
  | 'subdomain';

export const TECHNIQUE_LABEL: Record<Technique, string> = {
  homoglyph: 'Foreign letters',
  look_alike_letters: 'Look-alike letters',
  omission: 'Missing letter',
  repetition: 'Doubled letter',
  transposition: 'Swapped letters',
  neighbour_key: 'Neighbouring key',
  vowel_swap: 'Different vowel',
  hyphenation: 'Added hyphen',
  combo_word: 'Added service word',
  suffix_swap: 'Different ending',
  subdomain: 'Real name as a subdomain',
};

export const TECHNIQUE_HINT: Record<Technique, string> = {
  homoglyph: 'Cyrillic or Greek letters that render the same as Latin ones.',
  look_alike_letters: 'rn for m, vv for w, 1 for l, 0 for o.',
  omission: 'One letter left out.',
  repetition: 'One letter typed twice.',
  transposition: 'Two neighbouring letters swapped.',
  neighbour_key: 'A letter replaced by the key next to it.',
  vowel_swap: 'One vowel replaced by another.',
  hyphenation: 'A hyphen added inside the name.',
  combo_word: 'The real name wrapped in billing, secure, pay and similar.',
  suffix_swap: 'The same name with another ending, such as .co or .net.',
  subdomain: 'The real name placed in front of a domain the attacker owns.',
};

export interface Permutation {
  /** The domain as a person would see it in an address bar or a From line. */
  domain: string;
  /** The ASCII (punycode) form a mail server would see. Same as `domain` unless it uses foreign letters. */
  ascii: string;
  technique: Technique;
  /** Edits between the visual skeletons of the two names: 0 means they look identical. */
  visualDistance: number;
}

const QWERTY: Record<string, string> = {
  q: 'wa', w: 'qase', e: 'wsdr', r: 'edft', t: 'rfgy', y: 'tghu', u: 'yhji', i: 'ujko', o: 'iklp', p: 'ol',
  a: 'qwsz', s: 'awedxz', d: 'serfcx', f: 'drtgvc', g: 'ftyhbv', h: 'gyujnb', j: 'huikmn', k: 'jiolm', l: 'kop',
  z: 'asx', x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk',
  '1': '2q', '2': '13w', '3': '24e', '4': '35r', '5': '46t', '6': '57y', '7': '68u', '8': '79i', '9': '80o', '0': '9p',
};

/** Latin letters and the Cyrillic or Greek letters that render the same. */
const FOREIGN: Record<string, string[]> = {
  a: ['а'], c: ['с'], e: ['е'], i: ['і'], j: ['ј'], o: ['о', 'ο'], p: ['р'], s: ['ѕ'], x: ['х'], y: ['у'], h: ['һ'], k: ['κ'], v: ['ν'],
};

/** ASCII substitutions that read the same at a glance. */
const ASCII_LOOKS: Array<[string, string]> = [
  ['m', 'rn'], ['w', 'vv'], ['d', 'cl'], ['l', '1'], ['i', '1'], ['o', '0'], ['l', 'i'], ['i', 'l'], ['rn', 'm'], ['vv', 'w'], ['cl', 'd'], ['nn', 'm'], ['g', 'q'], ['q', 'g'],
];

const VOWELS = 'aeiou';
const COMBO = ['billing', 'secure', 'pay', 'invoice', 'support', 'accounts', 'verify', 'login'];
const SUFFIXES = ['com', 'co', 'net', 'org', 'io', 'in', 'co.in', 'biz', 'info', 'app'];
const SUBDOMAIN_HOSTS = ['secure-mail.com', 'invoice-portal.net', 'verify-account.io'];

function toAscii(domain: string): string {
  try {
    return new URL(`http://${domain}`).hostname;
  } catch {
    return domain;
  }
}

const VALID_ASCII_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/**
 * All lookalikes of `domain`, deduplicated, original excluded, ordered by how
 * hard they are to tell apart from the real thing. `limit` keeps the radar readable.
 */
export function permutations(domain: string, limit = 240): Permutation[] {
  const { name, suffix } = splitDomain(domain.trim().toLowerCase());
  if (!name) return [];
  const realSkel = domainSkeleton(name);
  const real = suffix ? `${name}.${suffix}` : name;
  const seen = new Set<string>([real]);
  const out: Permutation[] = [];

  const add = (candName: string, technique: Technique, candSuffix = suffix) => {
    if (!candName || candName === name && candSuffix === suffix) return;
    const isAscii = /^[\x00-\x7f]*$/.test(candName);
    if (isAscii && !VALID_ASCII_LABEL.test(candName)) return;
    const full = candSuffix ? `${candName}.${candSuffix}` : candName;
    if (seen.has(full)) return;
    seen.add(full);
    out.push({ domain: full, ascii: toAscii(full), technique, visualDistance: editDistance(domainSkeleton(candName), realSkel) });
  };

  const chars = [...name];
  chars.forEach((ch, i) => {
    const before = chars.slice(0, i).join('');
    const after = chars.slice(i + 1).join('');
    // Foreign letters: one substitution at a time, the classic IDN homograph.
    for (const f of FOREIGN[ch] ?? []) add(before + f + after, 'homoglyph');
    if (chars.length > 3) add(before + after, 'omission');
    add(before + ch + ch + after, 'repetition');
    if (i < chars.length - 1 && chars[i + 1] !== ch) add(before + chars[i + 1] + ch + chars.slice(i + 2).join(''), 'transposition');
    for (const k of QWERTY[ch] ?? '') add(before + k + after, 'neighbour_key');
    if (VOWELS.includes(ch)) for (const v of VOWELS) if (v !== ch) add(before + v + after, 'vowel_swap');
    if (i > 0 && ch !== '-' && chars[i - 1] !== '-') add(`${before}-${ch}${after}`, 'hyphenation');
  });

  // Every foreign letter at once: the hardest case to see.
  const allForeign = chars.map((c) => FOREIGN[c]?.[0] ?? c).join('');
  if (allForeign !== name) add(allForeign, 'homoglyph');

  for (const [from, to] of ASCII_LOOKS) {
    let at = name.indexOf(from);
    while (at !== -1) {
      add(name.slice(0, at) + to + name.slice(at + from.length), 'look_alike_letters');
      at = name.indexOf(from, at + 1);
    }
  }

  for (const w of COMBO) {
    add(`${name}-${w}`, 'combo_word');
    add(`${w}-${name}`, 'combo_word');
    add(`${name}${w}`, 'combo_word');
  }

  for (const s of SUFFIXES) if (s !== suffix) add(name, 'suffix_swap', s);

  for (const host of SUBDOMAIN_HOSTS) {
    const full = `${real}.${host}`;
    if (!seen.has(full)) {
      seen.add(full);
      const hostName = host.split('.')[0]!;
      out.push({ domain: full, ascii: toAscii(full), technique: 'subdomain', visualDistance: editDistance(domainSkeleton(hostName), realSkel) });
    }
  }

  return out.sort((a, b) => a.visualDistance - b.visualDistance || a.domain.localeCompare(b.domain)).slice(0, limit);
}
