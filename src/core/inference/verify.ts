/**
 * Where did a model call actually run?
 *
 * The answer comes only from what the SDK reports on the response
 * (`inferenceSource`), never from the mode that was requested. A missing or
 * unrecognised value is `unknown`, and an unknown location is never accepted
 * for a private Reader call.
 */
export type RequestedMode = 'only_on_device' | 'prefer_on_device' | 'only_in_cloud' | 'prefer_in_cloud';
export type ObservedSource = 'on_device' | 'in_cloud' | 'unknown';

export function observedSource(raw: unknown): ObservedSource {
  return raw === 'on_device' || raw === 'in_cloud' ? raw : 'unknown';
}

export interface SourceCheck {
  ok: boolean;
  /** True only when the location was reported and matches what was allowed. */
  verified: boolean;
  requested: RequestedMode;
  observed: ObservedSource;
  expected: string;
  reason: string;
}

/**
 * The private Reader may run on the device, or in the cloud only when the
 * user consented and the mode allowed it. Anything else fails closed.
 */
export function checkReaderSource(requested: RequestedMode, observed: ObservedSource, cloudConsent: boolean): SourceCheck {
  const base = { requested, observed };
  if (observed === 'unknown') {
    return { ...base, ok: false, verified: false, expected: 'on_device', reason: 'The SDK did not report where the Reader ran, so the result cannot be trusted as private.' };
  }
  if (observed === 'on_device') {
    return { ...base, ok: true, verified: true, expected: 'on_device', reason: 'The Reader ran on this device.' };
  }
  if (requested === 'only_on_device') {
    return { ...base, ok: false, verified: true, expected: 'on_device', reason: 'The Reader was restricted to this device but the response came from the cloud.' };
  }
  if (requested === 'prefer_on_device' && cloudConsent) {
    return { ...base, ok: true, verified: true, expected: 'on_device, or in_cloud with consent', reason: 'Gemini Nano was not used, and you allowed the cloud Reader.' };
  }
  return { ...base, ok: false, verified: true, expected: 'on_device', reason: 'The Reader ran in the cloud without your consent.' };
}

/**
 * The Planner never sees email, so where it ran is not a privacy question.
 * It is still recorded honestly: `unknown` is accepted but not verified.
 */
export function checkPlannerSource(observed: ObservedSource): SourceCheck {
  const base = { requested: 'only_in_cloud' as const, observed, expected: 'in_cloud' };
  if (observed === 'in_cloud') return { ...base, ok: true, verified: true, reason: 'The Planner ran in the cloud.' };
  if (observed === 'unknown') return { ...base, ok: true, verified: false, reason: 'The SDK did not report where the Planner ran.' };
  return { ...base, ok: false, verified: true, reason: 'The Planner was restricted to the cloud but reported running on this device.' };
}

/** Why the Reader took the path it did, recorded for every private call. */
export interface FallbackRecord {
  operation: string;
  /** What Chrome reported before the call. */
  localAvailability: string;
  cloudConsent: boolean;
  requested: RequestedMode;
  /** Why this mode was chosen. */
  reason: string;
  observed: ObservedSource;
  succeeded: boolean;
}

export function readerModeFor(localAvailability: string, cloudConsent: boolean): { requested: RequestedMode; reason: string } {
  if (!cloudConsent) {
    return {
      requested: 'only_on_device',
      reason: localAvailability === 'available' ? 'Gemini Nano is ready and cloud reading is not allowed.' : 'Cloud reading is not allowed, so the Reader may only run on this device.',
    };
  }
  return {
    requested: 'prefer_on_device',
    reason: localAvailability === 'available' ? 'Gemini Nano is ready; you also allowed the cloud if it fails.' : 'Gemini Nano is not ready and you allowed the cloud Reader.',
  };
}

/** Thrown when a private Reader result must not be used. */
export class InferenceBoundaryError extends Error {
  readonly check: SourceCheck;
  constructor(check: SourceCheck) {
    super(check.reason);
    this.name = 'InferenceBoundaryError';
    this.check = check;
  }
}
