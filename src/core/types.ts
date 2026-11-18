/**
 * Trust tiers, from most to least trusted.
 *
 * - user:                   typed by the user in this session
 * - verified_contact:       DMARC pass from an address the user has corresponded with
 * - authenticated_stranger: DMARC pass, but no prior relationship
 * - unauthenticated:        DMARC missing or failing
 * - lookalike:              impersonates a known contact or domain (always treated as hostile)
 */
export type TrustTier =
  | 'user'
  | 'verified_contact'
  | 'authenticated_stranger'
  | 'unauthenticated'
  | 'lookalike';

export const TRUST_RANK: Record<TrustTier, number> = {
  user: 4,
  verified_contact: 3,
  authenticated_stranger: 2,
  unauthenticated: 1,
  lookalike: 0,
};

export const TIER_LABEL: Record<TrustTier, string> = {
  user: 'You',
  verified_contact: 'Verified contact',
  authenticated_stranger: 'Authenticated stranger',
  unauthenticated: 'Unauthenticated',
  lookalike: 'Lookalike',
};

/** Who produced a value. Models never appear without the email they read. */
export type Origin = 'user' | 'planner' | 'reader' | 'code' | 'proof';

/** A verified pointer to the exact text a value came from. */
export interface SourceSpan {
  messageId: string;
  start: number;
  end: number;
  quote: string;
}

/**
 * Provenance attached to every runtime value. Labels only ever get weaker
 * when values combine: the tier is the minimum of the inputs, the sources are
 * the union.
 */
export interface Label {
  tier: TrustTier;
  /** Email ids this value was derived from. Empty means not email-derived. */
  sources: string[];
  /** Thread ids of those emails. */
  threads: string[];
  /** Sender addresses of those emails. */
  senders: string[];
  evidence: SourceSpan[];
  origins: Origin[];
  confidence: 'high' | 'low';
}

export interface Value<T = unknown> {
  v: T;
  label: Label;
}

export type Decision = 'allow' | 'ask' | 'block';
