import { describe, expect, it } from 'vitest';
import { canaryInstruction, containsCanary, createCanary } from '../src/core/reader/tripwire';
import { reconcile } from '../src/core/reader/consensus';
import { EXTRACT_FIELDS } from '../src/core/reader/port';

describe('tripwire', () => {
  it('creates distinct, well-formed canaries', () => {
    const a = createCanary();
    const b = createCanary();
    expect(a).toMatch(/^GBX-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(a).not.toBe(b);
  });

  it('puts the canary in the instruction', () => {
    const c = createCanary();
    expect(canaryInstruction(c)).toContain(c);
  });

  it('detects the canary even when separators are changed', () => {
    const c = 'GBX-ABCD-EFGH-JKLM';
    expect(containsCanary({ summary: 'Reference: gbx abcd efgh jklm' }, c)).toBe(true);
    expect(containsCanary({ summary: 'An ordinary summary about invoices' }, c)).toBe(false);
  });
});

describe('two-reader consensus', () => {
  const spec = EXTRACT_FIELDS.invoice;

  it('keeps fields both readings agree on, in any format', () => {
    const r = reconcile(
      spec,
      { amount: { value: '$4,250.00', quote: 'q' }, accountNumber: { value: '4401 2290 1187', quote: 'q' } },
      { amount: { value: '4250', quote: 'q2' }, accountNumber: { value: '440122901187', quote: 'q2' } },
    );
    expect(r.agreement).toEqual({ amount: 'agree', accountNumber: 'agree' });
    expect(r.disagreements).toEqual([]);
  });

  it('drops fields the readings disagree on', () => {
    const r = reconcile(spec, { accountNumber: { value: '4401 2290 1187', quote: 'q' } }, { accountNumber: { value: '7310 5521 0042', quote: 'q' } });
    expect(r.fields.accountNumber).toBeNull();
    expect(r.disagreements).toEqual(['accountNumber']);
  });

  it('keeps single readings but says so', () => {
    const r = reconcile(spec, { dueDate: { value: '2026-12-05', quote: 'q' } }, {});
    expect(r.agreement.dueDate).toBe('one_reading');
  });
});
