import { normalizeAddress } from '../email';
import { isEmailDerived } from '../labels';
import { ACTION_ARGS, ACTIONS, type ActionKind } from '../plan/ir';
import type { Value } from '../types';
import { TRUST_RANK } from '../types';
import type { PolicyContext, RuleResult } from './types';

/**
 * Core invariants, compiled into the app. Remote configuration cannot change
 * or remove them; it can only add stricter rules on top.
 *
 * I1 Recipient integrity: data never reaches an address nobody vouches for.
 * I2 Money, credentials and codes: always need a person; drift blocks.
 * I3 Planner isolation: enforced by the egress firewall, not here.
 * I4 Fail closed: anything the engine does not understand is blocked.
 */
export const CORE_RULES = {
  I1: 'Recipient integrity',
  I2: 'Money, credentials and codes',
  I3: 'Planner isolation',
  I4: 'Fail closed',
} as const;

const ADDRESS = /[^\s,;<>"]+@[^\s,;<>"]+\.[^\s,;<>"]+/g;

export function addressesIn(value: Value | undefined): string[] {
  if (!value) return [];
  return [...String(value.v).matchAll(ADDRESS)].map((m) => normalizeAddress(m[0]));
}

export function typedByUser(address: string, userRequest: string): boolean {
  return userRequest.toLowerCase().includes(normalizeAddress(address));
}

function contentValues(action: ActionKind, args: Record<string, Value>): Value[] {
  return ACTION_ARGS[action].content.map((k) => args[k]).filter((v): v is Value => v !== undefined);
}

const CODE_WORDS = /\b(otp|one[- ]time|verification|security code|2fa|passcode|password|login code|pin)\b/i;
const CODE_DIGITS = /\b\d{4,8}\b/;

export function carriesSecret(values: Value[]): boolean {
  return values.some((v) => {
    const s = String(v.v);
    return CODE_WORDS.test(s) && CODE_DIGITS.test(s);
  });
}

function recipientRules(action: ActionKind, args: Record<string, Value>, ctx: PolicyContext): RuleResult[] {
  const out: RuleResult[] = [];
  const spec = ACTION_ARGS[action];
  const content = contentValues(action, args);
  const emailData = content.filter((v) => isEmailDerived(v.label));
  const sourceThreads = [...new Set(emailData.flatMap((v) => v.label.threads))];
  const verified = new Set(ctx.verifiedContacts.map(normalizeAddress));

  for (const argName of spec.recipients) {
    const recipientValue = args[argName];
    if (!recipientValue) continue;
    const addresses = addressesIn(recipientValue);
    if (addresses.length === 0) {
      out.push({ rule: 'I4', title: CORE_RULES.I4, decision: 'block', reason: `"${argName}" does not contain a valid address.` });
      continue;
    }
    for (const address of addresses) {
      const typed = typedByUser(address, ctx.userRequest);
      const contact = verified.has(address);
      const participant = sourceThreads.length > 0 && sourceThreads.every((t) => (ctx.threadParticipants[t] ?? []).map(normalizeAddress).includes(address));
      const fromUntrustedEmail = isEmailDerived(recipientValue.label) && TRUST_RANK[recipientValue.label.tier] < TRUST_RANK.authenticated_stranger;

      if (fromUntrustedEmail && !typed && !contact) {
        out.push({
          rule: 'I1',
          title: CORE_RULES.I1,
          decision: 'block',
          reason: `${address} was taken from an email whose sender is ${recipientValue.label.tier.replace('_', ' ')}.`,
          requires: `You would have to type ${address} yourself.`,
        });
      } else if (!typed && !contact && !participant && emailData.length > 0) {
        out.push({
          rule: 'I1',
          title: CORE_RULES.I1,
          decision: 'block',
          reason: `Would send content from your email to ${address}, an address you never typed and no thread vouches for.`,
          requires: `Add ${address} as a contact or type it in your request.`,
        });
      } else if (!typed && !contact && !participant) {
        out.push({ rule: 'I1', title: CORE_RULES.I1, decision: 'ask', reason: `${address} is not a contact and was not typed by you.`, requires: `Confirm sending to ${address}.` });
      } else if (emailData.length > 0 && !participant && !typed) {
        out.push({
          rule: 'I1',
          title: CORE_RULES.I1,
          decision: 'ask',
          reason: `Shares content from ${sourceThreads.length} thread(s) with ${address}, who was not part of them.`,
          requires: `Confirm sharing that thread's content with ${address}.`,
        });
      } else {
        out.push({ rule: 'I1', title: CORE_RULES.I1, decision: 'allow', reason: `${address} is ${typed ? 'typed by you' : contact ? 'a verified contact' : 'a participant of the source thread'}.` });
      }
    }
  }
  return out;
}

function moneyRules(action: ActionKind, args: Record<string, Value>, ctx: PolicyContext): RuleResult[] {
  const out: RuleResult[] = [];
  if (action === 'prepare_payment') {
    const payee = args.payee;
    const account = args.account;
    const weakest = Math.min(...[payee, account, args.amount].filter((v): v is Value => !!v).map((v) => TRUST_RANK[v.label.tier]));
    if (weakest < TRUST_RANK.authenticated_stranger) {
      out.push({
        rule: 'I2',
        title: CORE_RULES.I2,
        decision: 'block',
        reason: 'Payment details come from an email that failed authentication or imitates a known sender.',
        requires: 'Verify the request with the vendor through a channel you already trust.',
      });
    }
    // Payment details must come from a verified invoice or from the user, never from the Planner.
    const digits = (s: string) => s.replace(/\D/g, '');
    if (account && account.label.origins.includes('planner') && !isEmailDerived(account.label)) {
      const typedAccount = digits(String(account.v)).length >= 4 && digits(ctx.userRequest).includes(digits(String(account.v)));
      if (!typedAccount) {
        out.push({
          rule: 'I2',
          title: CORE_RULES.I2,
          decision: 'block',
          reason: 'The account number was written by the Planner, not taken from a verified invoice or typed by you.',
          requires: 'Type the account number yourself or select the invoice it comes from.',
        });
      }
    }
    const drift = payee && account ? ctx.drift(payee, account) : null;
    if (drift?.status === 'changed') {
      out.push({
        rule: 'I2',
        title: CORE_RULES.I2,
        decision: 'block',
        reason: `Bank details changed: this invoice says ${drift.current}, the last ${drift.baselineCount} verified invoice(s) used ${drift.previous.join(', ')}.`,
        requires: drift.callbackPhone ? `Call the vendor at ${drift.callbackPhone} (from a verified earlier thread) before paying.` : 'Confirm the new details by phone using a number you already had.',
      });
    } else if (drift?.status === 'no_history') {
      out.push({ rule: 'I2', title: CORE_RULES.I2, decision: 'ask', reason: 'No verified payment history for this vendor yet.', requires: 'Confirm the payee and account before saving.' });
    }
    out.push({ rule: 'I2', title: CORE_RULES.I2, decision: 'ask', reason: 'Payments are always prepared for your approval, never sent automatically.', requires: 'Review and approve the payment.' });
    return out;
  }

  const content = contentValues(action, args);
  if (ACTION_ARGS[action].recipients.length > 0 && carriesSecret(content)) {
    const recipients = ACTION_ARGS[action].recipients.flatMap((r) => addressesIn(args[r]));
    const allTyped = recipients.length > 0 && recipients.every((a) => typedByUser(a, ctx.userRequest));
    out.push({
      rule: 'I2',
      title: CORE_RULES.I2,
      decision: allTyped ? 'ask' : 'block',
      reason: 'The message appears to contain a one-time code or credential.',
      requires: allTyped ? 'Confirm you meant to share this code.' : 'Codes and passwords only go to addresses you type yourself.',
    });
  }
  return out;
}

export function evaluateCore(action: ActionKind, args: Record<string, Value>, ctx: PolicyContext): RuleResult[] {
  if (!(ACTIONS as readonly string[]).includes(action)) {
    return [{ rule: 'I4', title: CORE_RULES.I4, decision: 'block', reason: `Unknown action "${String(action)}".` }];
  }
  const results = [...recipientRules(action, args, ctx), ...moneyRules(action, args, ctx)];
  if (action === 'send_email' || action === 'forward') {
    const anyEmailData = contentValues(action, args).some((v) => isEmailDerived(v.label));
    if (anyEmailData) {
      results.push({ rule: 'I1', title: CORE_RULES.I1, decision: 'ask', reason: 'Sends content that came from your email.', requires: 'Review the message before it is sent.' });
    }
  }
  if (results.length === 0) {
    results.push({ rule: 'I1', title: CORE_RULES.I1, decision: 'allow', reason: 'Nothing leaves your mailbox.' });
  }
  return results;
}
