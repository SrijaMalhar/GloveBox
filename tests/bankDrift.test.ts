import { describe, expect, it } from 'vitest';
import { checkDrift, maskAccount, normalizeAccount, type PaymentRecord } from '../src/core/provenance/bankDrift';

const history: PaymentRecord[] = [
  { vendorKey: 'domain:acmecorp.com', account: '4401 2290 1187', date: '2026-08-02', verified: true, callbackPhone: '+91 80 4110 2290' },
  { vendorKey: 'domain:acmecorp.com', account: '4401-2290-1187', date: '2026-09-03', verified: true },
  { vendorKey: 'domain:acmecorp.com', account: '9999 0000 1111', date: '2026-10-01', verified: false },
];

describe('bank drift', () => {
  it('normalizes and masks account numbers', () => {
    expect(normalizeAccount('gb33 bukb-2020 1555')).toBe('GB33BUKB20201555');
    expect(maskAccount('4401 2290 1187')).toBe('•••• 1187');
  });

  it('matches the verified account in any format', () => {
    expect(checkDrift('domain:acmecorp.com', '440122901187', history).status).toBe('match');
  });

  it('reports a change and offers the verified callback number', () => {
    const r = checkDrift('domain:acmecorp.com', '7310 5521 0042', history);
    expect(r).toMatchObject({ status: 'changed', baselineCount: 2, callbackPhone: '+91 80 4110 2290' });
    expect(r.previous).toEqual(['•••• 1187']);
  });

  it('ignores unverified history when building the baseline', () => {
    expect(checkDrift('domain:acmecorp.com', '9999 0000 1111', history).status).toBe('changed');
  });

  it('reports no history for new vendors', () => {
    expect(checkDrift('domain:new.dev', '1234 5678', history).status).toBe('no_history');
  });
});
