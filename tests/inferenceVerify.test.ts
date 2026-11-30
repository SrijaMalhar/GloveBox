import { describe, expect, it } from 'vitest';
import { checkPlannerSource, checkReaderSource, InferenceBoundaryError, observedSource, readerModeFor } from '../src/core/inference/verify';

describe('inference source verification', () => {
  it('takes the location only from what the SDK reported', () => {
    expect(observedSource('on_device')).toBe('on_device');
    expect(observedSource('in_cloud')).toBe('in_cloud');
    expect(observedSource(undefined)).toBe('unknown');
    expect(observedSource('ON_DEVICE')).toBe('unknown');
    expect(observedSource(null)).toBe('unknown');
  });

  it('fails closed when an on-device-only Reader reports the cloud', () => {
    const c = checkReaderSource('only_on_device', 'in_cloud', true);
    expect(c.ok).toBe(false);
    expect(c.verified).toBe(true);
    expect(c.reason).toMatch(/restricted to this device/);
  });

  it('never accepts an unknown location for the Reader', () => {
    for (const mode of ['only_on_device', 'prefer_on_device'] as const) {
      for (const consent of [true, false]) expect(checkReaderSource(mode, 'unknown', consent).ok).toBe(false);
    }
  });

  it('accepts the cloud only with consent and a mode that allows it', () => {
    expect(checkReaderSource('prefer_on_device', 'in_cloud', true).ok).toBe(true);
    expect(checkReaderSource('prefer_on_device', 'in_cloud', false).ok).toBe(false);
    expect(checkReaderSource('only_on_device', 'on_device', false).ok).toBe(true);
  });

  it('records but does not trust an unreported Planner location', () => {
    expect(checkPlannerSource('in_cloud')).toMatchObject({ ok: true, verified: true });
    expect(checkPlannerSource('unknown')).toMatchObject({ ok: true, verified: false });
    expect(checkPlannerSource('on_device').ok).toBe(false);
  });

  it('chooses on-device-only unless the user consented to the cloud', () => {
    expect(readerModeFor('available', false).requested).toBe('only_on_device');
    expect(readerModeFor('downloadable', false).requested).toBe('only_on_device');
    expect(readerModeFor('unavailable', true).requested).toBe('prefer_on_device');
  });

  it('carries the failed check on the error', () => {
    const err = new InferenceBoundaryError(checkReaderSource('only_on_device', 'in_cloud', false));
    expect(err).toBeInstanceOf(Error);
    expect(err.check.observed).toBe('in_cloud');
  });
});
