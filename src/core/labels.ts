import type { Email } from './email';
import { normalizeAddress } from './email';
import type { Label, Origin, SourceSpan, TrustTier, Value } from './types';
import { TRUST_RANK } from './types';

function uniqSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

export function minTier(a: TrustTier, b: TrustTier): TrustTier {
  return TRUST_RANK[a] <= TRUST_RANK[b] ? a : b;
}

/** Label for words the user typed in this session. */
export function userLabel(): Label {
  return {
    tier: 'user',
    sources: [],
    threads: [],
    senders: [],
    evidence: [],
    origins: ['user'],
    confidence: 'high',
  };
}

/** Label for literals written by the Planner. Trusted as logic, never as an address book. */
export function plannerLabel(): Label {
  return { ...userLabel(), origins: ['planner'] };
}

/** Label for a value read out of an email. */
export function emailLabel(
  email: Pick<Email, 'id' | 'threadId' | 'from'>,
  tier: TrustTier,
  evidence: SourceSpan[] = [],
  origin: Origin = 'reader',
): Label {
  return {
    tier,
    sources: [email.id],
    threads: [email.threadId],
    senders: [normalizeAddress(email.from.address)],
    evidence,
    origins: [origin],
    confidence: 'high',
  };
}

/** Combine labels: weakest tier wins, everything else is a union. */
export function joinLabels(...labels: Label[]): Label {
  if (labels.length === 0) return userLabel();
  return labels.reduce((acc, l) => ({
    tier: minTier(acc.tier, l.tier),
    sources: uniqSorted([...acc.sources, ...l.sources]),
    threads: uniqSorted([...acc.threads, ...l.threads]),
    senders: uniqSorted([...acc.senders, ...l.senders]),
    evidence: [...acc.evidence, ...l.evidence],
    origins: uniqSorted([...acc.origins, ...l.origins]) as Origin[],
    confidence: acc.confidence === 'low' || l.confidence === 'low' ? 'low' : 'high',
  }));
}

export function isEmailDerived(label: Label): boolean {
  return label.sources.length > 0;
}

export function value<T>(v: T, label: Label): Value<T> {
  return { v, label };
}

export function lowConfidence(label: Label): Label {
  return { ...label, confidence: 'low' };
}
