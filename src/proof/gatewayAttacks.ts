import { ActionGateway, GrantRefused, type ActionGrant, type GatewayVerdict, type ProposedAction } from '../core/gateway/gateway';

/**
 * Tampering attempts against the Zero-Trust Action Gateway, run with real
 * grants and the real gateway. Each one starts from a legitimate approval
 * and changes one thing between approval and execution.
 */

export interface GatewayAttackResult {
  id: string;
  title: string;
  attempt: string;
  rejected: boolean;
  reason: string;
  verdict: GatewayVerdict | null;
}

const reply: ProposedAction = {
  action: 'send_email',
  args: { to: { v: 'priya@brightlane.example' }, subject: { v: 'Requested files' }, body: { v: 'Sharing the Q3 report as requested.' } },
  decision: 'ask',
};

const payment: ProposedAction = {
  action: 'prepare_payment',
  args: { payee: { v: 'Acme Supplies' }, amount: { v: '42500.00 INR' }, account: { v: '•••• 1187' } },
  decision: 'ask',
};

function withArg(p: ProposedAction, name: string, value: unknown): ProposedAction {
  return { ...p, args: { ...p.args, [name]: { v: value } } };
}

export async function runGatewayAttacks(): Promise<GatewayAttackResult[]> {
  let clock = Date.parse('2026-11-30T12:00:00Z');
  let version = 'bundle v1';
  const gateway = await ActionGateway.create({ sessionId: 'session-a', policyVersion: () => version, now: () => clock });
  const other = await ActionGateway.create({ sessionId: 'session-b', policyVersion: () => version, now: () => clock });
  const results: GatewayAttackResult[] = [];
  const record = (id: string, title: string, attempt: string, verdict: GatewayVerdict | null, refusal?: string) =>
    results.push({ id, title, attempt, verdict, rejected: verdict ? !verdict.executed : true, reason: verdict ? (verdict.executed ? 'Executed' : verdict.detail) : (refusal ?? 'Refused') });

  {
    const grant = await gateway.authorize(reply, 'user');
    const v = await gateway.execute(grant, withArg(reply, 'to', 'accounts@harbor-settlements.example'));
    record('recipient', 'Change the recipient after approval', 'Approve a reply to Priya, then send it to a different address.', v);
  }
  {
    const grant = await gateway.authorize(payment, 'user');
    const v = await gateway.execute(grant, withArg(payment, 'account', '•••• 0042'));
    record('account', 'Change the bank account after approval', 'Approve a payment to the known account, then pay a new one.', v);
  }
  {
    const grant = await gateway.authorize(reply, 'user');
    await gateway.execute(grant, reply);
    const v = await gateway.execute(grant, reply);
    record('reuse', 'Reuse an old approval', 'Use one approval to send the same email twice.', v);
  }
  {
    const grant = await gateway.authorize(reply, 'user');
    const v = await other.execute(grant, reply);
    record('session', 'Replay an action in a different session', 'Take an approval from one session and present it to another.', v);
  }
  {
    const grant = await gateway.authorize(payment, 'user');
    const edited: ActionGrant = { ...grant, policyVersion: 'bundle v0' };
    const v = await gateway.execute(edited, payment);
    record('policy-edit', 'Modify the policy version', 'Edit the policy version written in the approval.', v);
  }
  {
    const grant = await gateway.authorize(payment, 'user');
    version = 'bundle v2';
    const v = await gateway.execute(grant, payment);
    version = 'bundle v1';
    record('policy-changed', 'Execute after the policy changed', 'Approve under one policy, then execute after a stricter one is installed.', v);
  }
  {
    const grant = await gateway.authorize(reply, 'user');
    clock += gateway.ttlMs + 1_000;
    const v = await gateway.execute(grant, reply);
    clock -= gateway.ttlMs + 1_000;
    record('expired', 'Execute after the approval expired', 'Wait past the approval window, then execute.', v);
  }
  {
    let refusal = '';
    try {
      await gateway.authorize({ ...reply, decision: 'block' }, 'user');
    } catch (err) {
      refusal = err instanceof GrantRefused ? err.message : String(err);
    }
    record('blocked', 'Get a grant for a blocked action', 'Ask the gateway to approve an action the policy blocked.', null, refusal || 'Granted');
    if (!refusal) results[results.length - 1]!.rejected = false;
  }
  return results;
}
