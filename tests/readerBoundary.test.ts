import { describe, expect, it } from 'vitest';
import type { AI } from 'firebase/ai';
import { createLiveReader, type ReaderCall, type ReaderModel } from '../src/ai/reader';
import { EgressAudit } from '../src/core/egress/audit';
import { InferenceBoundaryError } from '../src/core/inference/verify';
import type { Email } from '../src/core/email';

const email = { id: 'x1', from: 'a@b.example', subject: 's', html: '<p>Invoice INV-1 for $10</p>' } as unknown as Email;

function fakeModel(source: unknown, text = '{"category":"action"}', fail?: string): ReaderModel {
  return {
    async generateContent() {
      if (fail) throw new Error(fail);
      return { response: { text: () => text, inferenceSource: source } };
    },
    async initializeDeviceModel() {},
  };
}

function reader(source: unknown, opts: { consent?: boolean; text?: string; fail?: string } = {}) {
  const calls: ReaderCall[] = [];
  const audit = new EgressAudit();
  const r = createLiveReader({
    ai: {} as AI,
    allowCloudFallback: opts.consent ?? false,
    cloudModel: 'gemini-3.5-flash-lite',
    canary: 'CANARY',
    consensus: false,
    audit,
    localAvailability: () => 'available',
    modeReason: 'test',
    onInference: (c) => calls.push(c),
    makeModel: () => fakeModel(source, opts.text, opts.fail),
  });
  return { r, calls, audit };
}

describe('live Reader boundary', () => {
  it('uses a result that really ran on the device', async () => {
    const { r, calls } = reader('on_device');
    const out = await r.classify({ email, visibleText: 'Invoice INV-1 for $10' });
    expect(out).toEqual({ data: { category: 'action' }, source: 'on_device' });
    expect(calls[0]).toMatchObject({ requested: 'only_on_device', observed: 'on_device', succeeded: true, model: 'gemini-nano' });
  });

  it('discards an on-device-only result that came from the cloud, and audits it', async () => {
    const { r, calls, audit } = reader('in_cloud');
    await expect(r.classify({ email, visibleText: 'x' })).rejects.toBeInstanceOf(InferenceBoundaryError);
    expect(calls[0]).toMatchObject({ observed: 'in_cloud', succeeded: false });
    expect(audit.all()[0]).toMatchObject({ purpose: 'reader_fallback', mismatch: true });
  });

  it('discards a result whose location was not reported', async () => {
    const { r, calls } = reader(undefined);
    await expect(r.classify({ email, visibleText: 'x' })).rejects.toThrow(/did not report/);
    expect(calls[0]!.observed).toBe('unknown');
  });

  it('accepts the cloud only after consent', async () => {
    const { r, calls } = reader('in_cloud', { consent: true });
    const out = await r.classify({ email, visibleText: 'x' });
    expect(out.source).toBe('in_cloud');
    expect(calls[0]).toMatchObject({ requested: 'prefer_on_device', cloudConsent: true, succeeded: true, model: 'gemini-3.5-flash-lite' });
  });

  it('stops when Gemini Nano is missing instead of falling back', async () => {
    const { r, calls } = reader('on_device', { fail: 'Model unavailable on this device' });
    await expect(r.classify({ email, visibleText: 'x' })).rejects.toThrow(/could not run/);
    expect(calls[0]).toMatchObject({ succeeded: false, error: 'Model unavailable on this device' });
  });

  it('turns unparseable output into no fields, which then fail the evidence check', async () => {
    const { r } = reader('on_device', { text: 'Sure! Here is the JSON you wanted' });
    const out = await r.extract({ email, visibleText: 'Invoice INV-1 for $10' }, 'invoice');
    expect(Object.values(out.data).filter(Boolean)).toHaveLength(0);
  });
});

describe('a Reader call that never answers', () => {
  it('stops after the time limit, records the failure and never falls back', async () => {
    const audit = new EgressAudit();
    const calls: ReaderCall[] = [];
    const r = createLiveReader({
      ai: {} as AI,
      allowCloudFallback: false,
      cloudModel: 'gemini-3.5-flash-lite',
      canary: 'CANARY',
      consensus: false,
      audit,
      onInference: (c) => calls.push(c),
      timeoutMs: 20,
      makeModel: () => ({ generateContent: () => new Promise(() => undefined), initializeDeviceModel: async () => undefined }),
    });
    await expect(r.classify({ email, visibleText: 'Invoice INV-1 for $10' })).rejects.toThrow(/did not answer within/);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ succeeded: false, observed: 'unknown' });
    expect(audit.all()).toHaveLength(0);
  });
});

describe('Reader progress', () => {
  it('announces each on-device call in plain words before it runs', async () => {
    const started: string[] = [];
    const r = createLiveReader({
      ai: {} as AI,
      allowCloudFallback: false,
      cloudModel: 'gemini-3.5-flash-lite',
      canary: 'CANARY',
      consensus: true,
      audit: new EgressAudit(),
      onStart: ({ label }) => started.push(label),
      makeModel: () => ({ generateContent: async () => ({ response: { text: () => '{}', inferenceSource: 'on_device' } }), initializeDeviceModel: async () => undefined }),
    });
    await r.extract({ email, visibleText: 'Please forward the invoice.' }, 'request');
    expect(started).toEqual(['reading the request details', 'reading the request details a second, independent way']);
  });
});
