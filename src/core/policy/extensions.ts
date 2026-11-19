import { domainOf } from '../email';
import { isEmailDerived } from '../labels';
import { ACTION_ARGS, ACTIONS } from '../plan/ir';
import type { TrustTier, Value } from '../types';
import { TRUST_RANK } from '../types';
import { addressesIn, typedByUser } from './core';
import type { ExtensionRule, PolicyInput, RuleResult } from './types';

const TIERS: TrustTier[] = ['user', 'verified_contact', 'authenticated_stranger', 'unauthenticated', 'lookalike'];
const WHEN_KEYS = new Set(['recipientDomainIn', 'recipientNotTypedByUser', 'argTierBelow', 'amountAbove', 'emailDerived']);
const RULE_KEYS = new Set(['id', 'title', 'actions', 'when', 'decision', 'reason']);

/**
 * Strict schema check for a remote rule. Unknown keys, unknown actions and
 * any decision other than ask or block make the whole bundle invalid: an
 * extension that tries to say "allow" is an attempt to loosen policy.
 */
export function validateExtension(rule: unknown): string | null {
  const r = rule as Partial<ExtensionRule> & Record<string, unknown>;
  if (!r || typeof r !== 'object') return 'rule must be an object';
  for (const k of Object.keys(r)) if (!RULE_KEYS.has(k)) return `unknown key "${k}"`;
  if (typeof r.id !== 'string' || !/^P\d{1,3}$/.test(r.id)) return 'rule ids look like P1';
  if (typeof r.title !== 'string' || typeof r.reason !== 'string') return 'title and reason are required';
  if (r.decision !== 'ask' && r.decision !== 'block') return `decision "${String(r.decision)}" is not allowed: extensions can only ask or block`;
  if (!Array.isArray(r.actions) || r.actions.length === 0 || !r.actions.every((a) => (ACTIONS as readonly string[]).includes(a))) return 'actions must list known actions';
  if (r.when !== undefined) {
    if (typeof r.when !== 'object' || r.when === null) return 'when must be an object';
    for (const k of Object.keys(r.when)) if (!WHEN_KEYS.has(k)) return `unknown condition "${k}"`;
    const t = r.when.argTierBelow;
    if (t && (typeof t.arg !== 'string' || !TIERS.includes(t.tier))) return 'argTierBelow needs an arg and a known tier';
  }
  return null;
}

function amountOf(v: Value | undefined): number | null {
  if (!v) return null;
  const n = Number(String(v.v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** An extension fires only when every condition it lists holds. */
export function matches(rule: ExtensionRule, input: PolicyInput): boolean {
  if (!rule.actions.includes(input.action)) return false;
  const w = rule.when ?? {};
  const spec = ACTION_ARGS[input.action];
  const recipients = spec.recipients.flatMap((r) => addressesIn(input.args[r]));

  if (w.recipientDomainIn) {
    const set = new Set(w.recipientDomainIn.map((d) => d.toLowerCase()));
    if (!recipients.some((a) => set.has(domainOf(a)))) return false;
  }
  if (w.recipientNotTypedByUser && !recipients.some((a) => !typedByUser(a, input.ctx.userRequest))) return false;
  if (w.argTierBelow) {
    const v = input.args[w.argTierBelow.arg];
    if (!v || TRUST_RANK[v.label.tier] >= TRUST_RANK[w.argTierBelow.tier]) return false;
  }
  if (w.amountAbove !== undefined) {
    const a = amountOf(input.args.amount);
    if (a === null || a <= w.amountAbove) return false;
  }
  if (w.emailDerived && !spec.content.some((k) => input.args[k] && isEmailDerived(input.args[k]!.label))) return false;
  return true;
}

export function evaluateExtensions(rules: ExtensionRule[], input: PolicyInput): RuleResult[] {
  return rules
    .filter((r) => matches(r, input))
    .map((r) => ({ rule: r.id, title: r.title, decision: r.decision, reason: r.reason, requires: r.decision === 'ask' ? `Approve: ${r.title.toLowerCase()}.` : undefined }));
}
