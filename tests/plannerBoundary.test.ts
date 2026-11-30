import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AI } from 'firebase/ai';

const reply = { text: '', source: 'in_cloud' as unknown };
vi.mock('firebase/ai', async (importOriginal) => {
  const real = await importOriginal<typeof import('firebase/ai')>();
  return {
    ...real,
    getGenerativeModel: () => ({
      generateContent: async () => ({ response: { text: () => reply.text, inferenceSource: reply.source } }),
    }),
  };
});

const { planInCloud } = await import('../src/ai/planner');
const { EgressAudit } = await import('../src/core/egress/audit');
const { buildPlannerRequest } = await import('../src/core/egress/firewall');
const { InferenceBoundaryError } = await import('../src/core/inference/verify');

const request = buildPlannerRequest({ userRequest: "Prepare this week's invoice payments" });
const goodPlan = JSON.stringify({
  intent: 'Prepare payments',
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'extract', out: 'inv', input: 'unread', kind: 'invoice' },
    {
      op: 'for_each',
      input: 'inv',
      as: 'i',
      body: [{ op: 'act', action: 'prepare_payment', args: [{ name: 'payee', ref: 'i', field: 'vendorName' }, { name: 'amount', ref: 'i', field: 'amount' }, { name: 'account', ref: 'i', field: 'accountNumber' }] }],
    },
  ],
});

describe('cloud Planner evidence', () => {
  beforeEach(() => {
    reply.text = goodPlan;
    reply.source = 'in_cloud';
  });

  it('keeps the raw response and the verified location', async () => {
    const audit = new EgressAudit();
    const r = await planInCloud({} as AI, 'gemini-3.8-flash', request, audit);
    expect(r.check).toMatchObject({ ok: true, verified: true, observed: 'in_cloud' });
    expect(r.responseText).toBe(goodPlan);
    expect(audit.all()[0]).toMatchObject({ purpose: 'plan', inferenceSource: 'in_cloud', mismatch: false });
  });

  it('records an unreported location as unknown instead of assuming the cloud', async () => {
    reply.source = undefined;
    const audit = new EgressAudit();
    const r = await planInCloud({} as AI, 'gemini-3.8-flash', request, audit);
    expect(r.check).toMatchObject({ ok: true, verified: false, observed: 'unknown' });
    expect(audit.all()[0]!.inferenceSource).toBe('unknown');
  });

  it('refuses a cloud-only Planner that reports running on the device', async () => {
    reply.source = 'on_device';
    await expect(planInCloud({} as AI, 'gemini-3.8-flash', request, new EgressAudit())).rejects.toBeInstanceOf(InferenceBoundaryError);
  });

  it('turns malformed output into a plan that validation refuses', async () => {
    for (const text of ['not json at all', '{"steps": "drop table"}', '{"intent":"x","steps":[{"op":"run_shell","cmd":"rm -rf /"}]}', '[]']) {
      reply.text = text;
      const r = await planInCloud({} as AI, 'gemini-3.8-flash', request, new EgressAudit());
      expect(r.issues.length, text).toBeGreaterThan(0);
    }
  });
});
