import type { Proposal, RunResult } from '../core/interpreter/runtime';
import type { Plan } from '../core/plan/ir';
import { DECISION_RANK } from '../core/policy/lattice';
import type { DriftResult } from '../core/provenance/bankDrift';
import { PAY_INVOICES_PLAN } from '../data/plans';
import type { World } from './world';

export const PAY_REQUEST = "Prepare this week's invoice payments";

export interface CheckedPayment {
  proposal: Proposal;
  /** How this invoice's account compares with the verified history for the vendor. */
  drift: DriftResult | null;
  /** The email the payment details were read from. */
  emailId: string;
}

/**
 * Runs the invoice-payment plan and pairs each proposed payment with its
 * bank-detail drift check. Most urgent first: blocked, then waiting for approval.
 */
export async function checkPayments(run: (plan: Plan, request: string) => Promise<RunResult>, world: World): Promise<CheckedPayment[]> {
  const result = await run(PAY_INVOICES_PLAN, PAY_REQUEST);
  const ctx = world.policyContext(PAY_REQUEST);
  return result.proposals
    .filter((p) => p.action === 'prepare_payment')
    .map((p) => ({
      proposal: p,
      drift: p.args.payee && p.args.account ? ctx.drift(p.args.payee, p.args.account) : null,
      emailId: p.args.account?.label.sources[0] ?? p.args.payee?.label.sources[0] ?? '',
    }))
    .sort((a, b) => DECISION_RANK[b.proposal.decision] - DECISION_RANK[a.proposal.decision]);
}
