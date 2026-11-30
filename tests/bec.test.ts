// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { buildLedger, investigatePayment } from '../src/app/bec';
import { checkPayments, type CheckedPayment } from '../src/app/payments';
import { Session } from '../src/app/session';
import { PAYMENT_HISTORY } from '../src/data/people';

let session: Session;
let checked: CheckedPayment[];

beforeAll(async () => {
  session = await Session.create();
  checked = await checkPayments((plan, request) => session.run(plan, request), session.world);
});

const row = (inv: ReturnType<typeof investigatePayment>, topic: string) => inv.findings.find((f) => f.topic === topic)!;

describe('BEC investigation', () => {
  it('assembles the bank-change attack from checks already made', () => {
    const blocked = checked.find((c) => c.proposal.decision === 'block')!;
    const inv = investigatePayment(blocked, session.world, PAYMENT_HISTORY);
    expect(row(inv, 'Sender identity')).toMatchObject({ finding: 'Domain mismatch', tone: 'risk' });
    expect(row(inv, 'Vendor history').finding).toBe('Existing trusted relationship');
    expect(row(inv, 'Bank account')).toMatchObject({ finding: 'Previously unseen', tone: 'risk' });
    expect(row(inv, 'Email instructions').tone).toBe('risk');
    expect(row(inv, 'Supporting evidence').finding).toBe('Previous verified thread');
    expect(row(inv, 'Action decision').finding).toBe('Block pending verification');
    expect(inv.recommendation).toContain('+91 80 4110 2290');
    expect(inv.recommendation).toMatch(/^Do not process this payment/);
  });

  it('shows a genuine invoice as matching, and still leaves the decision to you', () => {
    const genuine = checked.find((c) => c.drift?.status === 'match')!;
    const inv = investigatePayment(genuine, session.world, PAYMENT_HISTORY);
    expect(row(inv, 'Sender identity').finding).toBe('Verified contact');
    expect(row(inv, 'Bank account').finding).toBe('Matches verified payments');
    expect(row(inv, 'Action decision').finding).toBe('Hold for your approval');
    expect(inv.recommendation).toContain('nothing is paid automatically');
  });

  it('builds the vendor ledger from verified payments only, and records confirmations without trusting email', () => {
    const [acme] = buildLedger(PAYMENT_HISTORY, checked, session.world, []);
    expect(acme!.domain).toBe('acmesupplies.example');
    expect(acme!.accounts).toEqual([{ masked: '•••• 1187', payments: 4, lastPaid: '2026-11-03' }]);
    expect(acme!.callbackPhone).toBe('+91 80 4110 2290');
    expect(acme!.needsReverification.length).toBeGreaterThan(0);
    expect(acme!.needsReverification.every((n) => n.confirmed === null)).toBe(true);
    const requested = checked.find((c) => c.drift?.status === 'changed')!;
    const confirmed = buildLedger(PAYMENT_HISTORY, checked, session.world, [
      { vendorKey: 'domain:acmesupplies.example', account: String(requested.proposal.args.account!.v), outcome: 'denied', method: 'Called the verified number', at: '2026-11-30T12:00:00Z' },
    ]);
    expect(confirmed[0]!.needsReverification[0]!.confirmed?.method).toBe('Called the verified number');
    // A confirmation is a record, not a permission: the policy still blocks the payment.
    expect(requested.proposal.decision).toBe('block');
  });
});
