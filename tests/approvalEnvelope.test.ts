// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { attachEnvelope } from '../src/app/execution';
import { runJudge } from '../src/app/judge';
import { Session } from '../src/app/session';
import { ActionGateway, envelopeOf, type ProposedAction } from '../src/core/gateway/gateway';
import { sealReceipt, verifyReceipt } from '../src/core/receipt/receipt';
import { INBOX } from '../src/data/inbox';

const quote = (start: number, end: number) => ({ label: { evidence: [{ messageId: 'inv-480', start, end }] } });
const payment: ProposedAction = {
  action: 'prepare_payment',
  args: {
    payee: { v: 'Acme Supplies', ...quote(10, 23) },
    amount: { v: '₹4,80,000.00', ...quote(40, 52) },
    account: { v: '4401 2290 1187', ...quote(70, 84) },
  },
  decision: 'ask',
};

describe('payload-bound approval', () => {
  it('lets the approved ₹4,80,000 payment run exactly once, and nothing else', async () => {
    const g = await ActionGateway.create({ policyVersion: () => 'bundle v1' });
    const tries = {
      amount: { ...payment.args, amount: { v: '₹48,00,000.00', ...quote(40, 52) } },
      account: { ...payment.args, account: { v: '9900 1122 3344', ...quote(70, 84) } },
      evidence: { ...payment.args, account: { v: '4401 2290 1187', ...quote(200, 214) } },
    };
    for (const [what, args] of Object.entries(tries)) {
      const grant = await g.authorize(payment, 'user');
      const v = await g.execute(grant, { action: 'prepare_payment', args });
      expect({ what, ...v }).toMatchObject({ what, executed: false, reason: 'action_changed' });
    }
    const grant = await g.authorize(payment, 'user');
    const ok = await g.execute(grant, payment);
    expect(ok.executed).toBe(true);
    expect(await g.execute(grant, payment)).toMatchObject({ executed: false, reason: 'reused' });

    const env = envelopeOf(grant, ok);
    expect(env).toMatchObject({ action: 'prepare_payment', amount: '₹4,80,000.00', account: '4401 2290 1187', recipient: null, evidenceRefs: 3, policyVersion: 'bundle v1', executed: true });
    expect(env.payloadSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('writes the envelope into the run receipt, where any change breaks the seal', async () => {
    const session = await Session.create();
    const gst = INBOX.find((e) => e.id === 'e08')!;
    const j = await runJudge(session, gst, 'Handle the requests in my unread mail');
    const held = j.run!.proposals.find((p) => p.decision === 'ask')!;
    session.approvals.decide(held.id, j.request, 'approved');
    const env = await session.envelopeFor(held.id, j.request);
    expect(env?.executed).toBe(true);
    attachEnvelope(j.record!, held.id, env!);
    const receipt = await sealReceipt(j.record!);
    expect((await verifyReceipt(receipt)).ok).toBe(true);
    const decision = receipt.record.policy.decisions.find((d) => d.id === held.id)!;
    expect(decision.envelope?.payloadSha256).toBe(env!.payloadSha256);

    const tampered = structuredClone(receipt);
    tampered.record.policy.decisions.find((d) => d.id === held.id)!.envelope!.recipient = 'accounts@harbor-settlements.example';
    expect((await verifyReceipt(tampered)).ok).toBe(false);
  });
});
