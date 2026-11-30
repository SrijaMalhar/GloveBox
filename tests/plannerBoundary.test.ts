import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AI } from 'firebase/ai';

const reply = { text: '', source: 'in_cloud' as unknown };
const seen: { requestOptions?: unknown } = {};
vi.mock('firebase/ai', async (importOriginal) => {
  const real = await importOriginal<typeof import('firebase/ai')>();
  return {
    ...real,
    getGenerativeModel: (_ai: unknown, _params: unknown, requestOptions?: unknown) => (seen.requestOptions = requestOptions, {
      generateContent: async () => ({ response: { text: () => reply.text, inferenceSource: reply.source } }),
    }),
  };
});

const { isTransientPlannerError, planInCloud, PLANNER_TIMEOUT_MS } = await import('../src/ai/planner');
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

describe('a busy or slow Planner', () => {
  beforeEach(() => {
    reply.text = goodPlan;
    reply.source = 'in_cloud';
  });

  it('gives the SDK a 30-second limit instead of its 180-second default', async () => {
    await planInCloud({} as AI, 'gemini-3.8-flash', request, new EgressAudit());
    expect(PLANNER_TIMEOUT_MS).toBe(30_000);
    expect(seen.requestOptions).toEqual({ timeout: 30_000 });
    await planInCloud({} as AI, 'gemini-3.8-flash', request, new EgressAudit(), 5_000);
    expect(seen.requestOptions).toEqual({ timeout: 5_000 });
  });

  it('retries only when the service was overloaded, rate-limited or too slow', () => {
    const fetchError = (status: number, message: string) => Object.assign(new Error(message), { customErrorData: { status } });
    // The reply Gemini gave on 30 November 2026.
    expect(isTransientPlannerError(fetchError(500, 'This model is currently experiencing high demand. Please try again later.'))).toBe(true);
    expect(isTransientPlannerError(fetchError(503, 'Service unavailable'))).toBe(true);
    expect(isTransientPlannerError(fetchError(429, 'Resource exhausted'))).toBe(true);
    expect(isTransientPlannerError(Object.assign(new Error('aborted'), { name: 'AbortError' }))).toBe(true);
    expect(isTransientPlannerError(new Error('[503 ] The model is overloaded.'))).toBe(true);
    // Refusals are final: a retry would only hide them.
    expect(isTransientPlannerError(fetchError(401, 'App Check token is invalid'))).toBe(false);
    expect(isTransientPlannerError(fetchError(403, 'API not enabled'))).toBe(false);
    expect(isTransientPlannerError(fetchError(400, 'Invalid JSON schema'))).toBe(false);
    expect(isTransientPlannerError(new InferenceBoundaryError({ ok: false, verified: false, requested: 'only_in_cloud', observed: 'on_device', expected: 'in_cloud', reason: 'ran on the device' } as never))).toBe(false);
  });
});
