import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sealReceipt, verifyReceipt } from '../src/core/receipt/receipt';
// @ts-expect-error: plain JavaScript script, verified against the app's implementation here
import { verify as verifyWithNode } from '../scripts/verify-receipt.mjs';
import { sampleRecord } from './helpers/record';

const NOW = new Date('2026-11-30T12:00:02Z');

describe('security receipts', () => {
  it('seals a record and verifies it in the app and with the standalone script', async () => {
    const r = await sealReceipt(sampleRecord(), NOW);
    expect(r.integrity.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyReceipt(r)).toMatchObject({ ok: true });
    const node = verifyWithNode(JSON.parse(JSON.stringify(r)));
    expect(node.ok).toBe(true);
    expect(node.digest).toBe(r.integrity.digest);
  });

  it('does not depend on key order', async () => {
    const r = await sealReceipt(sampleRecord(), NOW);
    const reverse = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverse) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)])) : v;
    const reordered = reverse(JSON.parse(JSON.stringify(r)));
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(r));
    expect(await verifyReceipt(reordered)).toMatchObject({ ok: true });
  });

  it('detects a modified policy version, decision or byte count', async () => {
    for (const edit of [
      (x: ReturnType<typeof sampleRecord>) => (x.policy.version = 'core only'),
      (x: ReturnType<typeof sampleRecord>) => (x.policy.decisions[0]!.decision = 'allow'),
      (x: ReturnType<typeof sampleRecord>) => (x.egress.rawEmailBytes = 12),
    ]) {
      const r = await sealReceipt(sampleRecord(), NOW);
      edit(r.record);
      const check = await verifyReceipt(r);
      expect(check.ok).toBe(false);
      expect(check.reason).toMatch(/changed after it was sealed/);
      expect(verifyWithNode(r).ok).toBe(false);
    }
  });

  it('refuses an internally inconsistent receipt even when the digest matches', async () => {
    const r = await sealReceipt(sampleRecord({ planner: { ...sampleRecord().planner, sent: true, controlSha256: 'b'.repeat(64) } }), NOW);
    expect(await verifyReceipt(r)).toMatchObject({ ok: false });
  });

  it('verifies from the command line', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gbx-'));
    const file = join(dir, 'receipt.json');
    writeFileSync(file, JSON.stringify(await sealReceipt(sampleRecord(), NOW)));
    const out = execFileSync('node', ['scripts/verify-receipt.mjs', file], { encoding: 'utf8' });
    expect(out).toMatch(/^VERIFIED/);
  });
});
