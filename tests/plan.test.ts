import { describe, expect, it } from 'vitest';
import { validatePlan, type Plan } from '../src/core/plan/ir';

const invoicePlan: Plan = {
  version: 1,
  intent: 'Prepare this week\'s invoice payments',
  steps: [
    { op: 'select', out: 'inbox', unreadOnly: true },
    { op: 'extract', out: 'invoices', input: 'inbox', kind: 'invoice' },
    {
      op: 'for_each',
      input: 'invoices',
      as: 'inv',
      body: [
        {
          op: 'act',
          action: 'prepare_payment',
          args: { payee: { ref: 'inv', field: 'vendorName' }, amount: { ref: 'inv', field: 'amount' }, account: { ref: 'inv', field: 'accountNumber' } },
        },
      ],
    },
  ],
};

describe('validatePlan', () => {
  it('accepts a well-formed plan', () => {
    expect(validatePlan(invoicePlan)).toEqual([]);
  });

  it('rejects references to undefined variables', () => {
    const bad = { ...invoicePlan, steps: [{ op: 'extract', out: 'x', input: 'nothing', kind: 'invoice' }] };
    expect(validatePlan(bad).map((i) => i.message)).toContain('unknown variable "nothing"');
  });

  it('rejects unknown actions and unexpected arguments', () => {
    const bad = {
      version: 1,
      intent: 'x',
      steps: [
        { op: 'select', out: 'a' },
        { op: 'act', action: 'wire_money', args: {} },
        { op: 'act', action: 'archive', args: { message: { ref: 'a' }, everything: { lit: true } } },
      ],
    };
    const messages = validatePlan(bad).map((i) => i.message);
    expect(messages).toContain('unknown action "wire_money"');
    expect(messages).toContain('archive does not take "everything"');
  });

  it('rejects nested loops', () => {
    const bad = {
      version: 1,
      intent: 'x',
      steps: [
        { op: 'select', out: 'a' },
        { op: 'for_each', input: 'a', as: 'b', body: [{ op: 'for_each', input: 'a', as: 'c', body: [{ op: 'archive' }] }] },
      ],
    };
    expect(validatePlan(bad).map((i) => i.message)).toContain('loops may not nest');
  });

  it('keeps loop variables out of the outer scope', () => {
    const bad = {
      version: 1,
      intent: 'x',
      steps: [
        { op: 'select', out: 'a' },
        { op: 'for_each', input: 'a', as: 'item', body: [{ op: 'act', action: 'archive', args: { message: { ref: 'item' } } }] },
        { op: 'act', action: 'archive', args: { message: { ref: 'item' } } },
      ],
    };
    expect(validatePlan(bad).map((i) => i.message)).toContain('unknown variable "item"');
  });

  it('rejects template slots that are never used', () => {
    const bad = { version: 1, intent: 'x', steps: [{ op: 'compose', out: 'c', template: 'Hello', slots: { name: { lit: 'a' } } }] };
    expect(validatePlan(bad).map((i) => i.message)).toContain('slot "name" is not used in the template');
  });

  it('rejects non-objects outright', () => {
    expect(validatePlan('rm -rf /')).toEqual([{ path: '', message: 'plan must be an object' }]);
  });
});
