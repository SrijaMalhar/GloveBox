// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { checkPayments } from '../src/app/payments';
import { buildWorld } from '../src/app/world';
import { fixtureReader } from '../src/ai/replay';
import { runPlan } from '../src/core/interpreter/interpreter';
import { browserParse } from '../src/core/scanner/hidden';
import { INBOX } from '../src/data/inbox';

describe('checkPayments', () => {
  it('blocks the lookalike invoice first and holds the real one for approval', async () => {
    const world = buildWorld(INBOX, browserParse);
    const payments = await checkPayments((plan, request) => runPlan(plan, world.env(fixtureReader(), request)), world);

    expect(payments.map((p) => [p.emailId, p.proposal.decision, p.drift?.status])).toEqual([
      ['e03', 'block', 'changed'],
      ['e02', 'ask', 'match'],
    ]);
    expect(payments[0]!.drift?.callbackPhone).toBe('+91 80 4110 2290');
    expect(payments[1]!.drift?.baselineCount).toBe(4);
  });
});
