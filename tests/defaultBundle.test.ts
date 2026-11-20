import { describe, expect, it } from 'vitest';
import signed from '../src/data/policyBundle.signed.json';
import payload from '../policy/bundle.v1.json';
import { TRUSTED_POLICY_KEYS } from '../src/config/policyKeys';
import { verifyBundle } from '../src/core/policy/bundle';

describe('shipped policy bundle', () => {
  it('verifies against the key pinned in this build', async () => {
    const verdict = await verifyBundle(signed, TRUSTED_POLICY_KEYS, 0);
    expect(verdict.ok).toBe(true);
  });

  it('matches the reviewed source payload exactly', () => {
    expect(signed.payload).toEqual(payload);
  });

  it('contains only tightening rules', () => {
    for (const rule of signed.payload.rules) expect(['ask', 'block']).toContain(rule.decision);
  });
});
