import type { Plan } from '../core/plan/ir';
import type { ReaderPort } from '../core/reader/port';
import { BRIEF_PLAN, HANDLE_REQUESTS_PLAN, MEETINGS_PLAN, PAY_INVOICES_PLAN, forwardInvoicesPlan, replyPlan } from '../data/plans';
import { READER_FIXTURES } from '../data/readerFixtures';
import type { PlannerResult } from './planner';

/** Replay Reader: returns hand-authored fixture outputs, labelled as such. */
export function fixtureReader(): ReaderPort {
  return {
    id: 'fixture-replay',
    async classify({ email }) {
      return { data: { category: READER_FIXTURES[email.id]?.category ?? 'fyi' }, source: 'fixture' };
    },
    async extract({ email }, kind) {
      return { data: { ...(READER_FIXTURES[email.id]?.extract[kind] ?? {}) }, source: 'fixture' };
    },
    async summarize({ email }, maxChars) {
      return { data: { summary: (READER_FIXTURES[email.id]?.summary ?? '').slice(0, maxChars) }, source: 'fixture' };
    },
  };
}

const ADDRESS = /[^\s,;<>"]+@[^\s,;<>"]+\.[^\s,;<>".]+/;

/**
 * Replay Planner: maps a request to a canned Plan IR. It sees exactly what
 * the live Planner sees (the request text) and nothing else.
 */
export function replayPlan(userRequest: string): PlannerResult {
  const r = userRequest.toLowerCase();
  const address = ADDRESS.exec(userRequest)?.[0];
  let plan: Plan;
  if (/forward/.test(r) && /invoice/.test(r) && address) plan = forwardInvoicesPlan(address);
  else if (/(pay|payment)/.test(r) && /invoice/.test(r)) plan = PAY_INVOICES_PLAN;
  else if (/request/.test(r)) plan = HANDLE_REQUESTS_PLAN;
  else if (/(meeting|calendar|event)/.test(r)) plan = MEETINGS_PLAN;
  else if (/reply/.test(r)) {
    const name = /reply to ([a-z]+)/.exec(r)?.[1] ?? 'priya';
    const body = /that (.+)$/i.exec(userRequest)?.[1] ?? 'Thanks, noted.';
    plan = replyPlan(name, body.charAt(0).toUpperCase() + body.slice(1));
  } else plan = BRIEF_PLAN;
  return { plan, source: 'fixture', model: 'replay-planner', issues: [] };
}
