import { describe, expect, it } from 'vitest';
import { FirewallLog, measureCrossing } from '../src/app/firewallLog';
import type { AppSnapshot } from '../src/core/egress/plannerCall';
import { preparePlannerRequest } from '../src/core/egress/plannerCall';
import { INBOX } from '../src/data/inbox';

const snapshot: AppSnapshot = { userRequest: 'Prepare this week’s invoice payments', inbox: INBOX, approvedHandles: {} };

describe('measureCrossing', () => {
  it('proves the real Planner request carries no email', async () => {
    const crossing = await measureCrossing(snapshot);
    expect(crossing.emailFree).toBe(true);
    expect(crossing.bytes).toBeGreaterThan(0);
    expect(crossing.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('catches a request builder that lets one subject line through', async () => {
    const leaky = (s: AppSnapshot) => ({ ...preparePlannerRequest(s), userRequest: `${s.userRequest} ${s.inbox[0]?.subject ?? ''}` });
    const crossing = await measureCrossing(snapshot, leaky);
    expect(crossing.emailFree).toBe(false);
  });
});

describe('FirewallLog', () => {
  it('totals what was built, what was sent and any email that crossed', () => {
    const log = new FirewallLog();
    const seen: number[] = [];
    log.subscribe((entries) => seen.push(entries.length));
    log.record({ bytes: 700, sha256: 'a', emailFree: true, sent: false });
    log.record({ bytes: 650, sha256: 'b', emailFree: true, sent: true });
    expect(log.totals()).toEqual({ built: 2, sent: 1, bytesSent: 650, emailBytes: 0, leaks: 0 });

    log.record({ bytes: 900, sha256: 'c', emailFree: false, sent: true });
    expect(log.totals()).toMatchObject({ emailBytes: 900, leaks: 1 });
    expect(seen).toEqual([1, 2, 3]);
    expect(log.all().map((e) => e.id)).toEqual([1, 2, 3]);
  });
});
