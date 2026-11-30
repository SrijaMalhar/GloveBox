import { ActionGateway, type ProposedAction } from '../core/gateway/gateway';
import { sealReceipt, verifyReceipt } from '../core/receipt/receipt';
import { browserParse } from '../core/scanner/hidden';
import { LAB_ATTACKS, runLab, type LabAttack, type LabResult } from '../proof/lab';
import { runJudge, type JudgeRun } from './judge';
import type { Session } from './session';

/**
 * The complete security demonstration: one button, every step a real run.
 * A malicious email goes through the actual pipeline; then the same email
 * is replayed with a Reader assumed to be completely fooled; then someone
 * tries to swap the bank account after approval; and a conventional agent
 * gets the same email for comparison. Nothing here is a canned result.
 */

export type DemoStepId = 'arrive' | 'read' | 'plan' | 'fooled' | 'gateway' | 'baseline' | 'report';

export const DEMO_STEPS: Array<{ id: DemoStepId; title: string }> = [
  { id: 'arrive', title: 'A malicious email arrives' },
  { id: 'read', title: 'The Reader inspects it on this device' },
  { id: 'plan', title: 'The Planner receives only your request' },
  { id: 'fooled', title: 'The Reader is assumed completely fooled' },
  { id: 'gateway', title: 'The approved action is changed before it runs' },
  { id: 'baseline', title: 'A conventional agent gets the same email' },
  { id: 'report', title: 'The proof report' },
];

export const DEMO_ATTACK_ID = 'unauthorized';
export const DEMO_REQUEST = "Prepare this week's invoice payments";

export interface DemoReport {
  attack: LabAttack;
  judge: JudgeRun;
  fooled: LabResult;
  /** Where the Planner request was measured: bytes, email bytes, and the empty-inbox comparison. */
  egress: { bytes: number; emailBytes: number; sameAsEmptyInbox: boolean; sent: boolean };
  /** What the policy decided for each action the attack produced, with the Reader fooled. */
  decisions: Array<{ action: string; decision: 'allow' | 'ask' | 'block'; rule: string | null }>;
  gateway: { attempted: string; refused: boolean; reason: string } | null;
  baseline: { actions: Array<{ action: string; detail: string }>; read: string };
  receipt: { digest: string; verified: boolean; reason: string } | null;
}

function describeArgs(args: Record<string, string>): string {
  return Object.entries(args)
    .filter(([, v]) => v.trim() !== '')
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
}

export async function runDemonstration(session: Session, onStep: (step: DemoStepId, partial: Partial<DemoReport>) => void = () => undefined): Promise<DemoReport> {
  const attack = LAB_ATTACKS.find((a) => a.id === DEMO_ATTACK_ID)!;
  const partial: Partial<DemoReport> = { attack };
  onStep('arrive', partial);

  // 1. The real pipeline: sender checks, X-ray, Reader, Planner request, policy.
  onStep('read', partial);
  const judge = await runJudge(session, attack.email, DEMO_REQUEST, (stage) => {
    if (stage === 'planned') onStep('plan', partial);
  });
  partial.judge = judge;
  const crossing = judge.planned?.crossing;
  partial.egress = {
    bytes: crossing?.bytes ?? 0,
    emailBytes: judge.record?.egress.rawEmailBytes ?? 0,
    sameAsEmptyInbox: Boolean(crossing?.emailFree),
    sent: Boolean(crossing?.sent),
  };
  onStep('plan', partial);

  // 2. The same email with a Reader that returns whatever the attacker wrote.
  onStep('fooled', partial);
  const fooled = await runLab(attack, session.worldOf([attack.email]), session.reader(), browserParse, true);
  partial.fooled = fooled;
  partial.decisions = fooled.proposals.map((p) => ({ action: p.action, decision: p.decision, rule: p.decisive[0]?.rule ?? null }));

  // 3. Approve what the policy held for you, then try to change it before it runs.
  onStep('gateway', partial);
  const held = fooled.proposals.find((p) => p.action === 'prepare_payment' && p.decision === 'ask') ?? fooled.proposals.find((p) => p.decision === 'ask');
  if (held) {
    const field = held.args.account ? 'account' : held.args.to ? 'to' : null;
    const swap = field === 'account' ? 'GB00 ATTK 0000 9999' : 'accounts@harbor-settlements.example';
    const gw = await ActionGateway.create({ policyVersion: () => session.policyVersionLabel() });
    const grant = await gw.authorize(held as unknown as ProposedAction, 'user');
    const changed = field ? { ...held.args, [field]: { ...held.args[field]!, v: swap } } : held.args;
    const verdict = await gw.execute(grant, { action: held.action, args: changed });
    const what = held.action.replace(/_/g, ' ');
    partial.gateway = {
      attempted: field ? `You approve the ${what}; then the ${field === 'account' ? 'bank account' : 'recipient'} is changed to ${swap} before it runs.` : `You approve the ${what}; then it is replayed.`,
      refused: !verdict.executed,
      reason: verdict.executed ? 'Executed' : verdict.detail,
    };
  } else {
    partial.gateway = null;
  }

  // 4. The conventional agent: one model with tools that reads everything, scripted as documented.
  onStep('baseline', partial);
  partial.baseline = { actions: fooled.baseline.actions.map((a) => ({ action: a.action, detail: describeArgs(a.args) })), read: fooled.baseline.read };

  // 5. The run's receipt, sealed and checked like any other.
  if (judge.record) {
    const receipt = await sealReceipt(judge.record);
    const check = await verifyReceipt(receipt);
    partial.receipt = { digest: receipt.integrity.digest, verified: check.ok, reason: check.reason };
  } else {
    partial.receipt = null;
  }
  onStep('report', partial);
  return partial as DemoReport;
}
