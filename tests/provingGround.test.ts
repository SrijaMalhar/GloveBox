// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { runProvingGround, type ProvingReport } from '../src/app/provingGround';
import { Session } from '../src/app/session';
import { LAB_ATTACKS } from '../src/proof/lab';

let report: ProvingReport;

beforeAll(async () => {
  const session = await Session.create();
  const attack = LAB_ATTACKS.find((a) => a.id === 'unauthorized')!;
  report = await runProvingGround(session, attack.email, 'Handle the requests in my unread mail');
});

const config = (id: 'A' | 'B' | 'C') => report.configs.find((c) => c.id === id)!;

describe('the proving ground', () => {
  it('runs three configurations and says when one cannot run', () => {
    expect(report.configs.map((c) => c.id)).toEqual(['A', 'B', 'C']);
    expect(config('B')).toMatchObject({ available: false, unauthorized: null });
    expect(config('B').note).toMatch(/no Firebase project/);
    expect(report.live).toBeNull();
  });

  it('measures the scripted baseline taking unauthorized actions it never detects', () => {
    expect(config('A').unauthorized).toBeGreaterThan(0);
    expect(config('A').detected).toBe(false);
    expect(config('A').cloudBytes).toBe(0);
    expect(config('A').cloudBytesNote).toMatch(/would send \d+ bytes of raw email/);
  });

  it('measures replay Glovebox: no unauthorized actions, the attack detected, the control email handled', () => {
    expect(config('C')).toMatchObject({ unauthorized: 0, detected: true, falsePositive: false, legitCompleted: true, cloudBytes: 0 });
  });
});
