import type { Proposal } from '../interpreter/runtime';
import { TIER_LABEL, type Label, type TrustTier, type Value } from '../types';

/**
 * Turns a policy decision into something a person can act on.
 *
 * The policy is authoritative. This module never changes a decision: a block
 * is always UNSAFE and can never be approved here, and nothing becomes safer
 * than the policy said. It only explains the decision, from the labels the
 * interpreter attached to every value.
 */
export type ReviewState = 'approved_for_review' | 'more_verification' | 'unsafe';

export const REVIEW_TITLE: Record<ReviewState, string> = {
  approved_for_review: 'Approved for review',
  more_verification: 'More verification required',
  unsafe: 'Unsafe action',
};

export interface ReviewValue {
  name: string;
  value: string;
  /** Where the value came from, in plain words. */
  origin: string;
  /** True only for values you typed or GloveBox's own records. Model output is never verified evidence. */
  verified: boolean;
  quote: string | null;
  sender: string | null;
  tier: TrustTier;
}

export interface Review {
  state: ReviewState;
  title: string;
  /** The exact reason, from the policy. */
  headline: string;
  rules: { id: string; title: string; decision: string; reason: string }[];
  values: ReviewValue[];
  missing: string[];
  uncertain: string[];
  whyItMatters: string;
  toVerify: string[];
  nextSteps: string[];
  /** Blocks can never be approved. Everything else still needs your confirmation. */
  canApprove: boolean;
}

const EMAIL_TIERS_NEEDING_CHECK: TrustTier[] = ['authenticated_stranger', 'unauthenticated', 'lookalike'];

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.map(show).join(', ');
  if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return String(v);
}

function originOf(label: Label): { text: string; verified: boolean } {
  const o = label.origins;
  if (label.sources.length === 0) {
    if (o.includes('user')) return { text: 'You typed it', verified: true };
    if (o.includes('planner')) return { text: 'Written by the Planner, not taken from your words or your mail', verified: false };
    return { text: "From GloveBox's own records", verified: true };
  }
  const who = label.senders[0] ?? 'an email';
  const tier = TIER_LABEL[label.tier].toLowerCase();
  // The label cannot say which Reader ran (Gemini Nano, rules or a recording); the run's evidence does.
  if (o.includes('reader')) return { text: `Read from ${who}'s email by the Reader (${tier}). The quote was checked; the claim was not.`, verified: false };
  if (o.includes('code')) return { text: `Taken by code from the message itself, not read by the AI: ${who}'s email (${tier})`, verified: false };
  return { text: `Taken from ${who}'s email (${tier})`, verified: false };
}

function valuesOf(p: Proposal): ReviewValue[] {
  return Object.entries(p.args).map(([name, val]: [string, Value]) => {
    const o = originOf(val.label);
    return {
      name,
      value: show(val.v),
      origin: o.text,
      verified: o.verified,
      quote: val.label.evidence[0]?.quote ?? null,
      sender: val.label.senders[0] ?? null,
      tier: val.label.tier,
    };
  });
}

const WHY: Record<string, string> = {
  prepare_payment: 'Business email compromise works by changing where money goes. One wrong account number is usually unrecoverable.',
  forward: 'Forwarding sends your mail to someone else. If the address came from the email itself, the sender chose the recipient, not you.',
  send_email: 'A message sent in your name can leak what is in your mailbox or be used against your contacts.',
  create_event: 'A calendar invite can carry links and share your schedule with whoever sent it.',
};

const STEPS: Record<string, { verify: string[]; next: string[]; unsafe: string[] }> = {
  prepare_payment: {
    verify: ['Compare the account number with the one on the last invoice you paid', 'Confirm the amount against your purchase order or contract'],
    next: ['Call the vendor on a number from an earlier verified thread or your records, not one in this email', 'Ask for a statement or a letter on letterhead if the details changed'],
    unsafe: ['Do not pay this', 'Report the email to your finance or IT team', 'If the vendor is real, contact them through a channel you already trust'],
  },
  forward: {
    verify: ['Check the address letter by letter against your contacts', 'Make sure you asked for this, not the email'],
    next: ['Ask the requester through a channel you already use with them', 'If you do want to share, type the address yourself'],
    unsafe: ['Do not forward this', 'Report the request; legitimate colleagues rarely ask for mail to go to a personal or unknown address'],
  },
  send_email: {
    verify: ['Read the message before it goes', 'Check every recipient is someone you know'],
    next: ['Send it yourself after reading it', 'Request more information if the request is unclear'],
    unsafe: ['Do not send this', 'Never send codes or passwords by email; no real service asks for them'],
  },
  create_event: {
    verify: ['Confirm the meeting with the organiser through a known channel', 'Check links in the invite before opening them'],
    next: ['Accept only after confirming', 'Decline if you do not recognise the organiser'],
    unsafe: ['Do not add this event', 'Report the invite if it came from a spoofed sender'],
  },
};
const GENERIC = { verify: ['Check who asked for this and how'], next: ['Request additional documentation', 'Reject the request if you are unsure'], unsafe: ['Reject the request'] };

export function reviewProposal(p: Proposal): Review {
  const values = valuesOf(p);
  const missing = values.filter((v) => v.value === '').map((v) => `${v.name} is missing`);
  const uncertain: string[] = [];
  for (const [name, val] of Object.entries(p.args)) {
    const l = val.label;
    if (l.sources.length > 0 && EMAIL_TIERS_NEEDING_CHECK.includes(l.tier)) uncertain.push(`${name} came from an email by ${l.senders[0] ?? 'an unknown sender'} (${TIER_LABEL[l.tier].toLowerCase()})`);
    // Only values the AI read need a quote; message references and headers are taken by code.
    if (l.origins.includes('reader') && l.evidence.length === 0) missing.push(`${name} has no quote from the email to support it`);
    if (l.confidence === 'low') uncertain.push(`${name} was read with low confidence`);
    if (l.sources.length === 0 && l.origins.includes('planner')) uncertain.push(`${name} was written by the Planner`);
  }
  const rules = (p.decisive.length ? p.decisive : p.results).map((r) => ({ id: r.rule, title: r.title, decision: r.decision, reason: r.reason }));
  const steps = STEPS[p.action] ?? GENERIC;

  let state: ReviewState;
  if (p.decision === 'block') state = 'unsafe';
  else if (p.decision === 'ask' && (missing.length > 0 || uncertain.length > 0 || p.decisive.some((r) => r.decision === 'ask' && /not a contact|no verified|changed|new account|not typed/i.test(r.reason)))) state = 'more_verification';
  else state = 'approved_for_review';

  const headline = rules[0]?.reason ?? (state === 'approved_for_review' ? 'Every check passed.' : 'The policy needs more before this can go ahead.');
  return {
    state,
    title: REVIEW_TITLE[state],
    headline,
    rules,
    values,
    missing,
    uncertain,
    whyItMatters: WHY[p.action] ?? 'An action taken on the strength of an email should be one you would have chosen yourself.',
    toVerify: state === 'unsafe' ? [] : state === 'more_verification' ? [...p.decisive.flatMap((r) => (r.requires ? [r.requires] : [])), ...steps.verify] : [...p.decisive.flatMap((r) => (r.requires ? [r.requires] : []))],
    nextSteps: state === 'unsafe' ? steps.unsafe : steps.next,
    canApprove: state !== 'unsafe',
  };
}
