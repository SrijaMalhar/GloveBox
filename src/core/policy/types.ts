import type { ActionKind } from '../plan/ir';
import type { DriftResult } from '../provenance/bankDrift';
import type { Decision, TrustTier, Value } from '../types';

/** Facts the policy engine may consult. All of them live on the device. */
export interface PolicyContext {
  /** The user's own words for this task. Addresses typed here are trusted. */
  userRequest: string;
  /** Addresses of contacts whose mail passes DMARC. */
  verifiedContacts: string[];
  /** Thread id to the addresses that took part in it. */
  threadParticipants: Record<string, string[]>;
  /** Bank-detail drift lookup for payment preparation. */
  drift: (payee: Value, account: Value) => DriftResult | null;
}

export interface RuleResult {
  rule: string;
  title: string;
  decision: Decision;
  reason: string;
  /** What the user would have to approve to proceed, when the decision is ask. */
  requires?: string;
}

export interface PolicyInput {
  action: ActionKind;
  args: Record<string, Value>;
  ctx: PolicyContext;
}

export interface PolicyOutcome {
  decision: Decision;
  results: RuleResult[];
  /** The rules that produced the final decision. */
  decisive: RuleResult[];
}

/** A remote, signed rule. It can only ask or block: there is no way to express allow. */
export interface ExtensionRule {
  id: string;
  title: string;
  actions: ActionKind[];
  when?: {
    /** Matches when any recipient's domain is in this list. */
    recipientDomainIn?: string[];
    /** Matches when a recipient was not typed by the user. */
    recipientNotTypedByUser?: boolean;
    /** Matches when the named argument's trust tier is below this tier. */
    argTierBelow?: { arg: string; tier: TrustTier };
    /** Matches when the amount argument exceeds this value. */
    amountAbove?: number;
    /** Matches when any content argument is derived from email. */
    emailDerived?: boolean;
  };
  decision: 'ask' | 'block';
  reason: string;
}

export interface PolicyBundle {
  version: number;
  issuedAt: string;
  rules: ExtensionRule[];
}

export interface SignedPolicyBundle {
  keyId: string;
  payload: PolicyBundle;
  /** Base64 Ed25519 signature over canonicalJson(payload). */
  signature: string;
}
