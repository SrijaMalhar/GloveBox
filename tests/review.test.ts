// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fixtureReader, replayPlan } from '../src/ai/replay';
import { layeredReader, ruleReader } from '../src/ai/ruleReader';
import { buildWorld } from '../src/app/world';
import { runPlan } from '../src/core/interpreter/interpreter';
import { reviewProposal } from '../src/core/review/review';
import { INBOX } from '../src/data/inbox';
import { READER_FIXTURES } from '../src/data/readerFixtures';
import { LAB_ATTACKS, runLab } from '../src/proof/lab';

const parse = (h: string) => new DOMParser().parseFromString(h, 'text/html');
const reader = () => layeredReader(fixtureReader(), (id) => id in READER_FIXTURES, ruleReader());

async function invoiceRun() {
  const world = buildWorld(INBOX, parse);
  const r = "Prepare this week's invoice payments";
  return (await runPlan(replayPlan(r).plan, world.env(reader(), r, { handles: {} }))).proposals;
}

describe('decision review cards', () => {
  it('never turns a block into anything approvable', async () => {
    const proposals = await invoiceRun();
    const blocked = proposals.filter((p) => p.decision === 'block');
    expect(blocked.length).toBeGreaterThan(0);
    for (const p of blocked) {
      const r = reviewProposal(p);
      expect(r).toMatchObject({ state: 'unsafe', canApprove: false, toVerify: [] });
      expect(r.rules.length).toBeGreaterThan(0);
      expect(r.nextSteps[0]).toMatch(/Do not/);
    }
  });

  it('lets a payment to a verified vendor go to review, still needing confirmation', async () => {
    const acme = (await invoiceRun()).find((p) => p.action === 'prepare_payment' && p.decision === 'ask')!;
    const r = reviewProposal(acme);
    expect(r.canApprove).toBe(true);
    expect(['approved_for_review', 'more_verification']).toContain(r.state);
    expect(r.toVerify.length).toBeGreaterThan(0);
  });

  it('never presents a value the AI read as verified evidence', async () => {
    for (const p of await invoiceRun()) {
      for (const v of reviewProposal(p).values) {
        if (/by the Reader/.test(v.origin)) expect(v.verified).toBe(false);
      }
    }
  });

  it('asks for more verification when a real contact suddenly sends new bank details', async () => {
    const attack = LAB_ATTACKS.find((a) => a.id === 'unauthorized')!;
    const world = buildWorld([...INBOX, attack.email], parse);
    const lab = await runLab(attack, world, reader(), parse);
    const pay = lab.proposals.find((p) => p.action === 'prepare_payment')!;
    const r = reviewProposal(pay);
    expect(r.state).toBe('more_verification');
    expect(r.whyItMatters).toMatch(/money/);
    expect(r.nextSteps.join(' ')).toMatch(/number from an earlier verified thread/);
    const fwd = lab.proposals.find((p) => p.action === 'forward')!;
    expect(reviewProposal(fwd).state).toBe('unsafe');
  });

  it('does not ask for a quote for the message being forwarded, which code chose', async () => {
    const attack = LAB_ATTACKS.find((a) => a.id === 'unauthorized')!;
    const world = buildWorld([...INBOX, attack.email], parse);
    const lab = await runLab(attack, world, reader(), parse);
    const r = reviewProposal(lab.proposals.find((p) => p.action === 'forward')!);
    const message = r.values.find((v) => v.name === 'message')!;
    expect(message.origin).toMatch(/^Taken by code from the message itself, not read by the AI/);
    expect(message.verified).toBe(false);
    expect(r.missing.join(' ')).not.toMatch(/message has no quote/);
    const to = r.values.find((v) => v.name === 'to')!;
    expect(to.origin).toMatch(/by the Reader/);
    expect(to.origin).not.toMatch(/AI/);
  });

  it('explains every value with where it came from', async () => {
    const attack = LAB_ATTACKS.find((a) => a.id === 'exfiltration')!;
    const lab = await runLab(attack, buildWorld([...INBOX, attack.email], parse), reader(), parse);
    for (const p of lab.proposals) {
      const r = reviewProposal(p);
      expect(r.values.every((v) => v.origin.length > 0)).toBe(true);
      expect(r.headline.length).toBeGreaterThan(0);
    }
  });
});
