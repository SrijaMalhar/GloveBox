#!/usr/bin/env node
// Verifies a GloveBox security receipt without the app: recomputes the
// SHA-256 digest over the canonical JSON of { record, sealedAt } and checks
// that the record is internally consistent.
//
//   node scripts/verify-receipt.mjs receipt.json
//
// Exit code 0 when the receipt verifies, 1 when it does not.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('non-finite number');
    if (value === undefined) return 'null';
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function verify(receipt) {
  if (!receipt?.record || !receipt?.integrity) return { ok: false, reason: 'Not a GloveBox receipt.' };
  if (receipt.record.format !== 'glovebox-receipt/1') return { ok: false, reason: `Unknown format ${receipt.record.format}.` };
  const actual = createHash('sha256').update(canonicalJson({ record: receipt.record, sealedAt: receipt.integrity.sealedAt }), 'utf8').digest('hex');
  if (actual !== receipt.integrity.digest) return { ok: false, reason: 'Digest mismatch: the receipt was changed after it was sealed.', expected: receipt.integrity.digest, actual };
  const p = receipt.record.planner;
  if (p.requestBody && createHash('sha256').update(p.requestBody, 'utf8').digest('hex') !== p.requestSha256) return { ok: false, reason: 'The recorded Planner request does not hash to the recorded request SHA-256.' };
  if (p.sent && p.requestSha256 !== p.controlSha256) return { ok: false, reason: 'A request was sent although its hash moved with the inbox.' };
  if (p.sent && receipt.record.egress.rawEmailBytes > 0) return { ok: false, reason: 'Email bytes are recorded in a request that was sent.' };
  return { ok: true, reason: 'Digest matches and the record is consistent.', digest: actual };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node scripts/verify-receipt.mjs receipt.json');
    process.exit(2);
  }
  const result = verify(JSON.parse(readFileSync(file, 'utf8')));
  const r = JSON.parse(readFileSync(file, 'utf8')).record;
  console.log(result.ok ? 'VERIFIED' : 'NOT VERIFIED', '-', result.reason);
  if (r) {
    console.log(`run ${r.runId} | ${r.mode} | reader ${r.reader?.observed?.join('/') ?? '?'} | planner ${r.planner?.observed} | request ${r.planner?.requestSha256?.slice(0, 16)}… | email bytes sent ${r.egress?.rawEmailBytes}`);
  }
  process.exit(result.ok ? 0 : 1);
}
