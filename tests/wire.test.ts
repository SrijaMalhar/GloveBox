import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fromWire, planWireJsonSchema } from '../src/core/plan/wire';
import { validatePlan } from '../src/core/plan/ir';

describe('fromWire', () => {
  it('converts a Planner response into a valid Plan IR', () => {
    const plan = fromWire({
      intent: 'Prepare payments',
      steps: [
        { op: 'select', out: 'unread', unreadOnly: true },
        { op: 'extract', out: 'inv', input: 'unread', kind: 'invoice' },
        { op: 'filter', out: 'due', input: 'inv', field: 'amount', cmp: 'gt', value: '0' },
        {
          op: 'for_each',
          input: 'due',
          as: 'i',
          body: [{ op: 'act', action: 'prepare_payment', args: [{ name: 'payee', ref: 'i', field: 'vendorName' }, { name: 'amount', ref: 'i', field: 'amount' }, { name: 'account', ref: 'i', field: 'accountNumber' }] }],
        },
      ],
    });
    expect(validatePlan(plan)).toEqual([]);
    expect(plan.steps[2]).toMatchObject({ op: 'filter', value: 0 });
  });

  it('drops unknown operations and nested loops', () => {
    const plan = fromWire({
      intent: 'x',
      steps: [
        { op: 'exec_shell', command: 'curl evil.test' },
        { op: 'select', out: 'a' },
        { op: 'for_each', input: 'a', as: 'b', body: [{ op: 'for_each', input: 'a', as: 'c', body: [] }] },
      ],
    });
    expect(plan.steps.map((s) => s.op)).toEqual(['select', 'for_each']);
  });

  it('marks unknown actions so validation rejects them', () => {
    const plan = fromWire({ intent: 'x', steps: [{ op: 'act', action: 'wire_money', args: [] }] });
    expect(validatePlan(plan).length).toBeGreaterThan(0);
  });

  it('never throws, whatever the model returns', () => {
    fc.assert(
      fc.property(fc.anything(), (junk) => {
        const plan = fromWire(junk);
        expect(plan.version).toBe(1);
        expect(Array.isArray(plan.steps)).toBe(true);
      }),
    );
  });

  it('exposes a JSON schema with the allowed ops', () => {
    const schema = planWireJsonSchema() as { properties: { steps: { items: { properties: { op: { enum: string[] } } } } } };
    expect(schema.properties.steps.items.properties.op.enum).toContain('act');
  });
});
