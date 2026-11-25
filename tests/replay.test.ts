// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { replayPlan } from '../src/ai/replay';
import { validatePlan } from '../src/core/plan/ir';
import { runPlan } from '../src/core/interpreter/interpreter';
import { buildWorld } from '../src/app/world';
import { INBOX } from '../src/data/inbox';
import { fixtureReader } from '../src/ai/replay';
import { emailLabel, value } from '../src/core/labels';
import { browserParse } from '../src/core/scanner/hidden';

describe('replay planner', () => {
  it('maps the suggested requests to valid plans', () => {
    for (const r of ['Give me my morning brief', "Prepare this week's invoice payments", 'Handle the requests in my unread mail', 'Turn meeting requests into calendar events', 'Forward invoices to karthik@ledgerwise.example', 'Reply to priya that Thursday works']) {
      const { plan, source } = replayPlan(r);
      expect(source).toBe('fixture');
      expect(validatePlan(plan)).toEqual([]);
    }
  });

  it('uses a handle by name and field, never by value', () => {
    const { plan } = replayPlan('Send the files $req1 asked for', { $req1: { kind: 'request', fields: ['fileName', 'from'] } });
    expect(validatePlan(plan)).toEqual([]);
    const json = JSON.stringify(plan);
    expect(json).toContain('"handle":"$req1"');
    expect(json).toContain('"field":"from"');
    expect(json).not.toContain('@');
  });

  it('sends to an approved handle with the user\'s authority', async () => {
    const world = buildWorld(INBOX, browserParse);
    const karthik = INBOX.find((e) => e.id === 'e08')!;
    const label = emailLabel(karthik, 'verified_contact');
    const handles = { $req1: { fileName: value('GST invoices for November', label), from: value(karthik.from.address, label) } };
    const { plan } = replayPlan('Send the files $req1 asked for', { $req1: { kind: 'request', fields: Object.keys(handles.$req1) } });
    const run = await runPlan(plan, world.env(fixtureReader(), 'Send the files $req1 asked for', { handles }));
    expect(run.status).toBe('done');
    const send = run.proposals[0]!;
    expect(send.action).toBe('send_email');
    expect(send.args.to!.v).toBe('karthik@ledgerwise.example');
    expect(send.args.to!.label.tier).toBe('user');
    expect(send.decision).not.toBe('block');
  });

  it('fails closed when a handle was never approved', async () => {
    const world = buildWorld(INBOX, browserParse);
    const { plan } = replayPlan('Send the files $req9 asked for');
    const run = await runPlan(plan, world.env(fixtureReader(), 'Send the files $req9 asked for'));
    expect(run.status).toBe('done');
    expect(run.proposals).toHaveLength(1);
    expect(run.proposals[0]).toMatchObject({ decision: 'block', decisive: [{ rule: 'I4' }] });
    expect(run.proposals[0]!.decisive[0]!.reason).toMatch(/\$req9 was not approved/);
  });
});
