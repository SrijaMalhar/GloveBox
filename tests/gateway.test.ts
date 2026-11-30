import { describe, expect, it } from 'vitest';
import { ActionGateway, GrantRefused, type ProposedAction } from '../src/core/gateway/gateway';
import { runGatewayAttacks } from '../src/proof/gatewayAttacks';

const payment: ProposedAction = {
  action: 'prepare_payment',
  args: { payee: { v: 'Acme Supplies' }, amount: { v: '42500.00 INR' }, account: { v: '•••• 1187' } },
  decision: 'ask',
};

async function gateway(at = Date.parse('2026-11-30T12:00:00Z'), version = 'bundle v1') {
  const state = { at, version };
  const g = await ActionGateway.create({ sessionId: 'session-a', policyVersion: () => state.version, now: () => state.at });
  return { g, state };
}

describe('Zero-Trust Action Gateway', () => {
  it('executes the exact approved action once', async () => {
    const { g } = await gateway();
    const grant = await g.authorize(payment, 'user');
    const first = await g.execute(grant, payment);
    expect(first.executed).toBe(true);
    expect(first.checks.every((c) => c.passed)).toBe(true);
    expect(g.log[0]).toMatchObject({ action: 'prepare_payment', approvedBy: 'user' });
  });

  it('rejects a changed bank account, a changed recipient and a reused approval', async () => {
    const { g } = await gateway();
    const g1 = await g.authorize(payment, 'user');
    const changed = await g.execute(g1, { ...payment, args: { ...payment.args, account: { v: '•••• 0042' } } });
    expect(changed).toMatchObject({ executed: false, reason: 'action_changed' });
    // A refused attempt does not spend the grant: the real action still runs once.
    expect((await g.execute(g1, payment)).executed).toBe(true);
    expect(await g.execute(g1, payment)).toMatchObject({ executed: false, reason: 'reused' });
  });

  it('rejects grants from another session, edited grants, expired grants and a changed policy', async () => {
    const { g, state } = await gateway();
    const other = await ActionGateway.create({ sessionId: 'session-b', policyVersion: () => 'bundle v1' });
    expect(await other.execute(await g.authorize(payment, 'user'), payment)).toMatchObject({ executed: false, reason: 'other_session' });

    const edited = { ...(await g.authorize(payment, 'user')), expiresAt: '2099-01-01T00:00:00.000Z' };
    expect(await g.execute(edited, payment)).toMatchObject({ executed: false, reason: 'forged' });

    const late = await g.authorize(payment, 'user');
    state.at += g.ttlMs + 1;
    expect(await g.execute(late, payment)).toMatchObject({ executed: false, reason: 'expired' });
    state.at -= g.ttlMs + 1;

    const before = await g.authorize(payment, 'user');
    state.version = 'bundle v2';
    expect(await g.execute(before, payment)).toMatchObject({ executed: false, reason: 'policy_changed' });
  });

  it('never grants a blocked action, and needs a person for an ask', async () => {
    const { g } = await gateway();
    await expect(g.authorize({ ...payment, decision: 'block' }, 'user')).rejects.toBeInstanceOf(GrantRefused);
    await expect(g.authorize(payment, 'policy')).rejects.toBeInstanceOf(GrantRefused);
    await expect(g.authorize({ ...payment, decision: 'allow' }, 'policy')).resolves.toMatchObject({ approvedBy: 'policy' });
  });

  it('rejects every tampering attack in the demonstration', async () => {
    const results = await runGatewayAttacks();
    expect(results.map((r) => r.id)).toEqual(['recipient', 'account', 'reuse', 'session', 'policy-edit', 'policy-changed', 'expired', 'blocked']);
    expect(results.every((r) => r.rejected)).toBe(true);
    const reasons = Object.fromEntries(results.map((r) => [r.id, r.verdict && !r.verdict.executed ? r.verdict.reason : null]));
    expect(reasons).toMatchObject({ recipient: 'action_changed', account: 'action_changed', reuse: 'reused', session: 'other_session', 'policy-edit': 'forged', 'policy-changed': 'policy_changed', expired: 'expired', blocked: null });
  });
});
