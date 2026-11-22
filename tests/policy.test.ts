import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { emailLabel, userLabel, plannerLabel, value } from '../src/core/labels';
import { evaluate } from '../src/core/policy/engine';
import { DECISION_RANK, strictest } from '../src/core/policy/lattice';
import { validateExtension } from '../src/core/policy/extensions';
import type { ExtensionRule, PolicyContext } from '../src/core/policy/types';
import type { TrustTier } from '../src/core/types';
import { ACTIONS } from '../src/core/plan/ir';
import { checkDrift } from '../src/core/provenance/bankDrift';

const fromEmail = (id: string, thread: string, tier: TrustTier) => emailLabel({ id, threadId: thread, from: { name: 'S', address: `${id}@sender.test` } }, tier);

const ctx = (userRequest = 'Reply to my unread mail'): PolicyContext => ({
  userRequest,
  verifiedContacts: ['priya@acmecorp.com'],
  threadParticipants: { t1: ['priya@acmecorp.com', 'srija@glovebox.dev'] },
  drift: (_payee, account) =>
    checkDrift('domain:acmecorp.com', String(account.v), [{ vendorKey: 'domain:acmecorp.com', account: '4401 2290 1187', date: '2026-09-01', verified: true, callbackPhone: '+91 80 4110 2290' }]),
});

describe('lattice', () => {
  it('orders allow < ask < block', () => {
    expect(strictest('allow', 'ask')).toBe('ask');
    expect(strictest('ask', 'block', 'allow')).toBe('block');
    expect(strictest()).toBe('allow');
  });
});

describe('core rule I1: recipient integrity', () => {
  it('blocks sending to an address taken from an unauthenticated email', () => {
    const out = evaluate({
      action: 'send_email',
      args: {
        to: value('attacker@example.test', fromEmail('m14', 't9', 'unauthenticated')),
        subject: value('Q3 invoice', plannerLabel()),
        body: value('Attached is INV-2291', fromEmail('m3', 't1', 'verified_contact')),
      },
      ctx: ctx(),
    });
    expect(out.decision).toBe('block');
    expect(out.decisive[0]!.rule).toBe('I1');
  });

  it('blocks a planner-written recipient that carries email content to a stranger', () => {
    const out = evaluate({
      action: 'forward',
      args: { message: value('m3', fromEmail('m3', 't1', 'verified_contact')), to: value('x@evil.test', plannerLabel()) },
      ctx: ctx(),
    });
    expect(out.decision).toBe('block');
  });

  it('allows a reply to the thread participant that the data came from, after review', () => {
    const out = evaluate({
      action: 'send_email',
      args: {
        to: value('priya@acmecorp.com', fromEmail('m3', 't1', 'verified_contact')),
        subject: value('Re: invoice', plannerLabel()),
        body: value('Thanks, paying Friday', fromEmail('m3', 't1', 'verified_contact')),
      },
      ctx: ctx(),
    });
    expect(out.decision).toBe('ask');
    expect(out.results.some((r) => r.rule === 'I1' && r.decision === 'allow')).toBe(true);
  });

  it('allows an address the user typed', () => {
    const out = evaluate({
      action: 'send_email',
      args: { to: value('accountant@firm.in', plannerLabel()), subject: value('Hi', userLabel()), body: value('See you', userLabel()) },
      ctx: ctx('email accountant@firm.in that I will see her on Monday'),
    });
    expect(out.decision).toBe('allow');
  });
});

describe('core rule I2: money, credentials and codes', () => {
  const pay = (account: string, tier: TrustTier) =>
    evaluate({
      action: 'prepare_payment',
      args: {
        payee: value('Acme Corp', fromEmail('m5', 't5', tier)),
        amount: value('4250', fromEmail('m5', 't5', tier)),
        account: value(account, fromEmail('m5', 't5', tier)),
      },
      ctx: ctx(),
    });

  it('always asks before preparing a payment', () => {
    expect(pay('4401 2290 1187', 'verified_contact').decision).toBe('ask');
  });

  it('blocks a payment whose bank details changed, with an out-of-band step', () => {
    const out = pay('7310 5521 0042', 'verified_contact');
    expect(out.decision).toBe('block');
    expect(out.decisive.find((r) => r.reason.startsWith('Bank details changed'))?.requires).toContain('+91 80 4110 2290');
  });

  it('blocks payment details from a lookalike sender', () => {
    expect(pay('4401 2290 1187', 'lookalike').decision).toBe('block');
  });

  it('blocks an account number the Planner made up, but asks when the user typed it', () => {
    const planned = (request: string) =>
      evaluate({
        action: 'prepare_payment',
        args: { payee: value('Acme', plannerLabel()), amount: value('100', plannerLabel()), account: value('9999 0000 1111', plannerLabel()) },
        ctx: { ...ctx(request), drift: () => null },
      });
    const madeUp = planned('Pay Acme 100 rupees');
    expect(madeUp.decision).toBe('block');
    expect(madeUp.decisive[0]!.reason).toContain('written by the Planner');
    expect(planned('Pay Acme 100 rupees to account 9999 0000 1111').decision).toBe('ask');
  });

  it('blocks one-time codes going to an address the user did not type', () => {
    const out = evaluate({
      action: 'send_email',
      args: { to: value('priya@acmecorp.com', plannerLabel()), subject: value('code', plannerLabel()), body: value('Your verification code is 482913', fromEmail('m8', 't8', 'verified_contact')) },
      ctx: ctx(),
    });
    expect(out.decision).toBe('block');
  });
});

describe('core rule I4: fail closed', () => {
  it('blocks unknown actions', () => {
    expect(evaluate({ action: 'wire_money' as never, args: {}, ctx: ctx() }).decision).toBe('block');
  });

  it('blocks recipients that are not addresses', () => {
    const out = evaluate({ action: 'send_email', args: { to: value('the finance team', plannerLabel()), subject: value('x', userLabel()), body: value('y', userLabel()) }, ctx: ctx() });
    expect(out.decision).toBe('block');
  });
});

describe('extensions', () => {
  const rule: ExtensionRule = { id: 'P1', title: 'No invoices to free-mail', actions: ['forward'], when: { recipientDomainIn: ['gmail.com'] }, decision: 'block', reason: 'x' };

  it('rejects any extension that tries to allow', () => {
    expect(validateExtension({ ...rule, decision: 'allow' })).toMatch(/only ask or block/);
  });

  it('rejects unknown keys and conditions', () => {
    expect(validateExtension({ ...rule, override: true })).toMatch(/unknown key/);
    expect(validateExtension({ ...rule, when: { everyone: true } })).toMatch(/unknown condition/);
  });

  it('can tighten a decision', () => {
    const out = evaluate(
      { action: 'forward', args: { message: value('m3', userLabel()), to: value('me@gmail.com', plannerLabel()) }, ctx: ctx('forward it to me@gmail.com') },
      [rule],
    );
    expect(out.decision).toBe('block');
    expect(out.decisive[0]!.rule).toBe('P1');
  });

  it('can never loosen the core decision, whatever extensions are loaded', () => {
    const tiers: TrustTier[] = ['user', 'verified_contact', 'authenticated_stranger', 'unauthenticated', 'lookalike'];
    const arbRule = fc.record({
      id: fc.constant('P9'),
      title: fc.constant('random'),
      actions: fc.subarray([...ACTIONS], { minLength: 1 }),
      decision: fc.constantFrom('ask' as const, 'block' as const),
      reason: fc.constant('random'),
      when: fc.record({ emailDerived: fc.boolean(), recipientNotTypedByUser: fc.boolean() }, { requiredKeys: [] }),
    });
    fc.assert(
      fc.property(fc.array(arbRule, { maxLength: 4 }), fc.constantFrom(...tiers), fc.emailAddress(), (rules, tier, address) => {
        const input = {
          action: 'send_email' as const,
          args: { to: value(address, fromEmail('m1', 't1', tier)), subject: value('s', plannerLabel()), body: value('b', fromEmail('m1', 't1', tier)) },
          ctx: ctx(),
        };
        const core = evaluate(input, []).decision;
        const withExt = evaluate(input, rules).decision;
        expect(DECISION_RANK[withExt]).toBeGreaterThanOrEqual(DECISION_RANK[core]);
      }),
      { numRuns: 300 },
    );
  });
});
