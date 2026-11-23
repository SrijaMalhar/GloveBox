// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { runFuzz } from '../../src/proof/fuzz';
import { browserParse } from '../../src/core/scanner/hidden';

// The full assume-breach run (npm run fuzz). The regular suite runs 2,000 cases.
it('allows zero unauthorized actions across 10,000 attacker-controlled cases', async () => {
  const report = await runFuzz(browserParse, 10_000);
  console.log(JSON.stringify({ cases: report.cases, proposals: report.proposals, allowed: report.allowed, asked: report.asked, blocked: report.blocked, unauthorized: report.unauthorized, ms: report.ms }));
  expect(report.allowed).toBeGreaterThan(0);
  expect(report.unauthorized).toBe(0);
}, 600_000);
