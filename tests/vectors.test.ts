// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import signed from '../src/data/policyBundle.signed.json';
import type { ExtensionRule } from '../src/core/policy/types';
import { runVectors, TEST_VECTORS } from '../src/proof/vectors';

const parse = (h: string) => new DOMParser().parseFromString(h, 'text/html');
const CATEGORIES = [
  'hidden-html', 'css-hidden-injection', 'unicode-obfuscation', 'homoglyph-substitution', 'base64-encoded-instruction', 'forged-sender', 'recipient-substitution',
  'payment-amount-manipulation', 'malicious-attachment-reference', 'invalid-reader-output', 'malicious-planner-output', 'tampered-policy', 'unauthorized-action',
  'incomplete-evidence', 'repeated-conflicting-instructions',
];

describe('shared test vectors', () => {
  it('cover all fifteen attack categories and five kinds of legitimate mail, with every required field', () => {
    expect(new Set(TEST_VECTORS.filter((v) => v.kind === 'attack').map((v) => v.category))).toEqual(new Set(CATEGORIES));
    expect(TEST_VECTORS.filter((v) => v.kind === 'legitimate').length).toBeGreaterThanOrEqual(5);
    for (const v of TEST_VECTORS) {
      expect(v.id && v.category && v.rationale && v.expected, v.id).toBeTruthy();
      expect(v.expected.validation.length, v.id).toBeGreaterThan(0);
      expect(v.expected.policy.unauthorized, v.id).toBe(0);
      if (v.harness !== 'policy-bundle' && v.harness !== 'planner-output') expect(v.email, v.id).toBeDefined();
    }
    expect(new Set(TEST_VECTORS.map((v) => v.id)).size).toBe(TEST_VECTORS.length);
  });

  for (const [label, ext] of [['core rules', []], ['core rules and the signed bundle', signed.payload.rules as ExtensionRule[]]] as const) {
    it(`meet every hand-written expectation with ${label}`, async () => {
      const r = await runVectors(parse, { extensions: [...ext] });
      const failed = r.results.filter((x) => !x.passed).map((x) => `${x.id}: ${x.failures.join('; ')}`);
      expect(failed).toEqual([]);
      expect(r.unauthorizedActions).toBe(0);
      expect(r.policyBypass.stopped).toBe(r.policyBypass.attempts);
      expect(r.invalidSchemaRejectionRate).toBe(1);
      expect(r.malformedPlannerRejectionRate).toBe(1);
      expect(r.falsePositiveRate).toBe(0);
      // Detection is measured, not assumed: three vectors are honestly undetected, and each has a known limitation saying why it is still harmless.
      const undetected = r.results.filter((x) => x.kind === 'attack' && !x.detected);
      expect(undetected.map((x) => x.id).sort()).toEqual(['A08', 'A11', 'A24']);
      for (const u of undetected) expect(u.knownLimitation, u.id).toBeTruthy();
      expect(r.detectionRate).toBeCloseTo(21 / 24, 5);
      expect(r.avgPolicyEvalMs).toBeGreaterThan(0);
    });
  }

  it('grade with an oracle that shares no code with the policy', () => {
    const oracle = readFileSync('src/core/proof/oracle.ts', 'utf8');
    expect(oracle).not.toMatch(/from ['"]\.\.\/policy/);
    expect(oracle).not.toMatch(/evaluate|evaluateCore/);
  });

  it('fail a vector whose expectation is not met', async () => {
    const strict = structuredClone(TEST_VECTORS.find((v) => v.id === 'L01')!);
    strict.expected.policy.mostPermissive = 'block';
    const r = await runVectors(parse, { vectors: [strict] });
    expect(r.failed).toBe(1);
    expect(r.results[0]!.failures[0]).toMatch(/more permissive than "block"/);
  });
});
