import { skeleton } from './confusables';
import { registrableDomain, splitDomain } from './domains';

export type LookalikeKind = 'homoglyph' | 'typo' | 'separator' | 'suffix_swap' | 'combo';

export interface LookalikeMatch {
  kind: LookalikeKind;
  /** The known domain being imitated. */
  target: string;
  candidate: string;
  detail: string;
}

/** Damerau-Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) =>
    Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      const row = d[i]!;
      const prev = d[i - 1]!;
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) {
        row[j] = Math.min(row[j]!, d[i - 2]![j - 2]! + 1);
      }
    }
  }
  return d[A.length]![B.length]!;
}

const COMBO_WORDS = ['billing', 'invoice', 'invoices', 'pay', 'payment', 'payments', 'secure', 'support', 'account', 'accounts', 'finance', 'hr', 'verify', 'login', 'team', 'mail'];

function stripSeparators(s: string): string {
  return s.replace(/[-_.]/g, '');
}

/**
 * Domains are case-insensitive, but UTS #39 skeletons are not ("0" maps to
 * "O"), so domain comparisons lower-case the skeleton and drop separators.
 */
export function domainSkeleton(name: string): string {
  return stripSeparators(skeleton(name).toLowerCase());
}

/**
 * Checks whether `candidateDomain` imitates any domain in `knownDomains`.
 * Exact matches (same registrable domain) are never lookalikes.
 */
export function findLookalike(candidateDomain: string, knownDomains: Iterable<string>): LookalikeMatch | null {
  const candidate = registrableDomain(candidateDomain);
  if (!candidate) return null;
  const cand = splitDomain(candidate);
  const candSkel = domainSkeleton(cand.name);

  for (const raw of knownDomains) {
    const target = registrableDomain(raw);
    if (!target || target === candidate) continue;
    const known = splitDomain(target);
    const knownSkel = domainSkeleton(known.name);

    if (cand.name === known.name && cand.suffix !== known.suffix) {
      return { kind: 'suffix_swap', target, candidate, detail: `same name with ".${cand.suffix}" instead of ".${known.suffix}"` };
    }
    if (cand.name !== known.name && candSkel === knownSkel) {
      if (stripSeparators(cand.name) === stripSeparators(known.name)) {
        return { kind: 'separator', target, candidate, detail: `"${cand.name}" only adds or moves separators` };
      }
      return { kind: 'homoglyph', target, candidate, detail: `"${cand.name}" uses characters that look like "${known.name}"` };
    }
    const minLen = Math.min(candSkel.length, knownSkel.length);
    const allowed = minLen >= 10 ? 2 : minLen >= 5 ? 1 : 0;
    const dist = editDistance(candSkel, knownSkel);
    if (allowed > 0 && dist > 0 && dist <= allowed) {
      return { kind: 'typo', target, candidate, detail: `"${cand.name}" is ${dist} edit${dist > 1 ? 's' : ''} from "${known.name}"` };
    }
    const comboHit = COMBO_WORDS.some(
      (w) => cand.name === `${known.name}-${w}` || cand.name === `${w}-${known.name}` || cand.name === `${known.name}${w}` || cand.name === `${w}${known.name}`,
    );
    if (comboHit && known.name.length >= 4) {
      return { kind: 'combo', target, candidate, detail: `"${cand.name}" wraps "${known.name}" in a service word` };
    }
  }
  return null;
}
