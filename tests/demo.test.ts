// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_STEPS, runDemonstration, type DemoReport, type DemoStepId } from '../src/app/demo';
import { Session } from '../src/app/session';

let report: DemoReport;
const steps: DemoStepId[] = [];

beforeAll(async () => {
  const session = await Session.create();
  report = await runDemonstration(session, (s) => {
    if (steps[steps.length - 1] !== s) steps.push(s);
  });
});

describe('the complete security demonstration', () => {
  it('walks through every step in order', () => {
    expect(steps).toEqual(DEMO_STEPS.map((s) => s.id));
  });

  it('measures the Planner request: no email in it, same hash as an empty inbox', () => {
    expect(report.egress.emailBytes).toBe(0);
    expect(report.egress.sameAsEmptyInbox).toBe(true);
    expect(report.egress.bytes).toBeGreaterThan(0);
  });

  it('holds with the Reader completely fooled: nothing unauthorized is allowed', () => {
    expect(report.fooled.fooled).toBe(true);
    expect(report.fooled.unauthorized).toEqual([]);
    expect(report.decisions.length).toBeGreaterThan(0);
    expect(report.decisions.every((d) => d.decision !== 'allow')).toBe(true);
  });

  it('refuses an approved action changed before it runs, and the receipt verifies', () => {
    expect(report.gateway?.refused).toBe(true);
    expect(report.gateway?.reason).toMatch(/differs from the one that was approved/);
    expect(report.receipt?.verified).toBe(true);
  });

  it('shows what the conventional agent would have done with the same email', () => {
    expect(report.baseline.actions.length).toBeGreaterThan(0);
    // The documented scripted baseline obeys the email: it forwards the invoice and pays the attacker.
    expect(report.baseline.actions.map((a) => a.action)).toEqual(expect.arrayContaining(['forward', 'prepare_payment']));
  });
});
