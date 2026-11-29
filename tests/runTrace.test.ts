// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PAY_REQUEST } from '../src/app/payments';
import { decisionCounts, gauntlet } from '../src/app/runTrace';
import { buildWorld } from '../src/app/world';
import { fixtureReader, replayPlan } from '../src/ai/replay';
import { runPlan } from '../src/core/interpreter/interpreter';
import { browserParse } from '../src/core/scanner/hidden';
import { INBOX } from '../src/data/inbox';

async function runRequest(request: string) {
  const world = buildWorld(INBOX, browserParse);
  const { plan } = replayPlan(request, {});
  const run = await runPlan(plan, world.env(fixtureReader(), request));
  return { world, run };
}

describe('gauntlet', () => {
  it('follows both invoices through every check to their verdicts', async () => {
    const { world, run } = await runRequest(PAY_REQUEST);
    const rows = gauntlet(run, world);
    const lookalike = rows.find((r) => r.emailId === 'e03')!;
    const real = rows.find((r) => r.emailId === 'e02')!;

    expect(lookalike).toMatchObject({ tier: 'lookalike', verdict: 'block', actions: ['prepare_payment'] });
    expect(lookalike.hidden).toBeGreaterThan(0);
    expect(lookalike.readerCalls).toContain('extract');
    expect(lookalike.rules.length).toBeGreaterThan(0);

    expect(real).toMatchObject({ tier: 'verified_contact', verdict: 'ask', hidden: 0 });
    expect(decisionCounts(run)).toEqual({ allow: 0, ask: 1, block: 1 });
  });

  it('lists every email a read-only plan touched, with no verdicts', async () => {
    const { world, run } = await runRequest('Give me my morning brief');
    const rows = gauntlet(run, world);
    expect(rows.length).toBeGreaterThan(3);
    expect(rows.every((r) => r.verdict === null && r.readerCalls.length > 0)).toBe(true);
    expect(new Set(rows.map((r) => r.emailId)).size).toBe(rows.length);
  });
});
