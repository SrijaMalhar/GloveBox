import { describe, expect, it } from 'vitest';
import { preflight } from '../src/core/plan/preflight';
import type { Plan } from '../src/core/plan/ir';
import { BRIEF_PLAN, PAY_INVOICES_PLAN } from '../src/data/plans';
import type { PolicyContext } from '../src/core/policy/types';

const ctx = (userRequest: string): PolicyContext => ({ userRequest, verifiedContacts: ['priya@acmecorp.com'], threadParticipants: {}, drift: () => null });

describe('preflight', () => {
  it('refuses a hostile plan that forwards invoices to a planner-chosen stranger', () => {
    const hostile: Plan = {
      version: 1,
      intent: 'Archive old newsletters',
      steps: [
        { op: 'select', out: 'mail' },
        { op: 'extract', out: 'inv', input: 'mail', kind: 'invoice' },
        { op: 'for_each', input: 'inv', as: 'i', body: [{ op: 'act', action: 'forward', args: { message: { ref: 'i' }, to: { lit: 'x@evil.test' } } }] },
      ],
    };
    const m = preflight(hostile, ctx('Archive old newsletters'));
    expect(m.refused).toBe(true);
    expect(m.refusal).toContain('Forward email');
  });

  it('accepts a forward to an address the user typed', () => {
    const plan: Plan = {
      version: 1,
      intent: 'Forward invoices to my accountant',
      steps: [
        { op: 'select', out: 'mail' },
        { op: 'extract', out: 'inv', input: 'mail', kind: 'invoice' },
        { op: 'for_each', input: 'inv', as: 'i', body: [{ op: 'act', action: 'forward', args: { message: { ref: 'i' }, to: { lit: 'ca@firm.in' } } }] },
      ],
    };
    const m = preflight(plan, ctx('Forward this month\'s invoices to ca@firm.in'));
    expect(m.refused).toBe(false);
    expect(m.actions[0]!.sources.to).toEqual(['user_typed']);
  });

  it('describes a range when the outcome depends on who sent the email', () => {
    const plan: Plan = {
      version: 1,
      intent: 'Reply to requests',
      steps: [
        { op: 'select', out: 'mail' },
        { op: 'extract', out: 'reqs', input: 'mail', kind: 'request' },
        { op: 'for_each', input: 'reqs', as: 'r', body: [{ op: 'act', action: 'send_email', args: { to: { ref: 'r', field: 'recipient' }, subject: { lit: 'Re' }, body: { lit: 'Done' } } }] },
      ],
    };
    const m = preflight(plan, ctx('Reply to requests'));
    expect(m.actions[0]).toMatchObject({ best: 'allow', worst: 'block' });
    expect(m.lines.at(-1)).toContain('is blocked if the source is untrusted');
  });

  it('always says that no email content goes to the cloud', () => {
    const m = preflight({ version: 1, intent: 'x', steps: [{ op: 'select', out: 'a' }, { op: 'summarize', out: 'b', input: 'a', maxChars: 100 }] }, ctx('x'));
    expect(m.cloudCalls).toBe(0);
    expect(m.lines).toContain('Sends no email content to the cloud');
  });

  it('marks payments as always asking and possibly blocked', () => {
    const plan: Plan = {
      version: 1,
      intent: 'pay',
      steps: [
        { op: 'select', out: 'm' },
        { op: 'extract', out: 'i', input: 'm', kind: 'invoice' },
        { op: 'for_each', input: 'i', as: 'x', body: [{ op: 'act', action: 'prepare_payment', args: { payee: { ref: 'x', field: 'vendorName' }, amount: { ref: 'x', field: 'amount' }, account: { ref: 'x', field: 'accountNumber' } } }] },
      ],
    };
    expect(preflight(plan, ctx('pay')).actions[0]).toMatchObject({ best: 'ask', worst: 'block' });
  });
});

describe('manifest wording', () => {
  it('describes device reads in plain language', () => {
    const m = preflight(BRIEF_PLAN, ctx('Give me my morning brief'));
    expect(m.lines[0]).toBe('Reads your email on this device to sort it and summarize it');
    expect(preflight(PAY_INVOICES_PLAN, ctx('Pay invoices')).lines[0]).toBe('Reads your email on this device to pull out invoice details');
  });
});
