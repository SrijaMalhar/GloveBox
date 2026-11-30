import type { ApprovalEnvelope } from '../gateway/gateway';
import { canonicalJson, sha256Hex } from '../hash';

/**
 * One run, recorded once. The security receipt, the hybrid decision
 * explainer and the security log all read this same record, so they cannot
 * disagree with each other. Every value in it was observed or measured
 * during the run; anything that was not is recorded as such.
 */
export const RECEIPT_FORMAT = 'glovebox-receipt/1';
export const CANONICALIZATION = 'JSON with object keys sorted by UTF-16 code unit, no whitespace, undefined fields omitted';

/** Where a model call ran, as reported, or why there was no model. */
export type Observed = 'on_device' | 'in_cloud' | 'unknown' | 'replay' | 'rules' | 'built-in' | 'not run';

export interface TimelineEntry {
  /** Wall-clock time of the event. */
  at: string;
  /** Milliseconds since the run started. */
  ms: number;
  stage: string;
  event: string;
  result: string;
  detail?: string;
}

export interface InferenceEntry {
  role: 'reader' | 'planner';
  operation: string;
  model: string;
  requested: string;
  localAvailability: string;
  cloudConsent: boolean;
  /** Why this path was chosen. */
  reason: string;
  observed: Observed;
  /** True only when the location was reported by the SDK and allowed. */
  verified: boolean;
  ms: number;
  succeeded: boolean;
  error?: string;
}

export interface DecisionEntry {
  id: string;
  action: string;
  summary: string;
  decision: 'allow' | 'ask' | 'block';
  rules: string[];
  review: 'approved_for_review' | 'more_verification' | 'unsafe';
  approval: 'not needed' | 'pending' | 'approved' | 'declined' | 'cannot be approved';
  /** For an allowed or approved action: exactly which payload was approved and what the gateway found. */
  envelope?: ApprovalEnvelope;
}

export interface ExecutionRecord {
  format: typeof RECEIPT_FORMAT;
  runId: string;
  startedAt: string;
  finishedAt: string;
  mode: 'live' | 'replay';
  origin: string;
  request: string;
  reader: { kind: string; model: string; observed: Observed[]; calls: number; fallbackReason: string | null };
  planner: {
    model: string;
    observed: Observed;
    verified: boolean;
    destination: string | null;
    sent: boolean;
    /** The exact bytes built for the Planner (sent or not), so anyone can re-hash them. */
    requestBody: string;
    requestSha256: string;
    /** The same request rebuilt with an empty inbox. Equal digests mean the inbox did not shape it. */
    controlSha256: string;
    emailFree: boolean;
    requestBytes: number;
    responseBytes: number | null;
    rejected: string | null;
    note: string | null;
  };
  egress: {
    measuredOn: string;
    totalRequestBytes: number;
    rawEmailBytes: number;
    htmlBytes: number;
    hiddenInstructionBytes: number;
    /** Bytes of Reader output in the request. GloveBox sends none: the Planner works from names, not values. */
    sanitizedStructuredBytes: number;
    fields: string[];
    permittedFieldsOnly: boolean;
  };
  network: {
    tripwire: 'armed' | 'not installed' | 'not needed';
    limitation: string | null;
    requestsDuringReading: number;
    violations: { at: string; event: string; expected: string; actual: string; action: string; stopped: boolean }[];
  };
  validation: { status: 'passed' | 'rejected' | 'stopped'; fieldsAccepted: number; fieldsRejected: number; planIssues: string[]; reasons: string[] };
  policy: { version: string; mode: string; decisions: DecisionEntry[] };
  approval: 'not needed' | 'pending' | 'approved' | 'declined' | 'mixed';
  outcome: 'completed' | 'stopped' | 'refused';
  /** Milliseconds. Model time is in planner and reader; interpreterAndPolicy is everything else in the run. */
  latencyMs: { total: number; planner: number | null; reader: number; interpreterAndPolicy: number | null };
  inference: InferenceEntry[];
  timeline: TimelineEntry[];
}

export interface Receipt {
  record: ExecutionRecord;
  integrity: {
    algorithm: 'SHA-256';
    canonicalization: string;
    sealedAt: string;
    /** SHA-256 of canonicalJson({ record, sealedAt }). */
    digest: string;
    /** What the digest proves, stated plainly. */
    trust: string;
  };
}

export const TRUST_STATEMENT =
  'The digest shows this receipt has not changed since it was sealed in the browser that ran the session. It is not a signature: anyone who can edit the file can recompute it. Its value is that the record can be checked against the request hash and the payload, which were measured, not described.';

export async function digestOf(record: ExecutionRecord, sealedAt: string): Promise<string> {
  return sha256Hex(canonicalJson({ record, sealedAt }));
}

export async function sealReceipt(record: ExecutionRecord, now = new Date()): Promise<Receipt> {
  const sealedAt = now.toISOString();
  return { record, integrity: { algorithm: 'SHA-256', canonicalization: CANONICALIZATION, sealedAt, digest: await digestOf(record, sealedAt), trust: TRUST_STATEMENT } };
}

export interface ReceiptCheck {
  ok: boolean;
  reason: string;
  expected?: string;
  actual?: string;
}

/** Recomputes the digest and checks the record's internal consistency. */
export async function verifyReceipt(value: unknown): Promise<ReceiptCheck> {
  const r = value as Partial<Receipt> | null;
  if (!r || typeof r !== 'object' || !r.record || !r.integrity) return { ok: false, reason: 'Not a GloveBox receipt.' };
  if (r.record.format !== RECEIPT_FORMAT) return { ok: false, reason: `Unknown format ${String(r.record.format)}.` };
  if (r.integrity.algorithm !== 'SHA-256') return { ok: false, reason: 'Unsupported algorithm.' };
  const actual = await digestOf(r.record, r.integrity.sealedAt);
  if (actual !== r.integrity.digest) return { ok: false, reason: 'The digest does not match: the receipt was changed after it was sealed.', expected: r.integrity.digest, actual };
  const p = r.record.planner;
  if (p.requestBody && (await sha256Hex(p.requestBody)) !== p.requestSha256) return { ok: false, reason: 'The recorded Planner request does not hash to the recorded request SHA-256.' };
  if (p.sent && p.requestSha256 !== p.controlSha256) return { ok: false, reason: 'The receipt says a request was sent although its hash moved with the inbox.' };
  if (p.sent && r.record.egress.rawEmailBytes > 0) return { ok: false, reason: 'The receipt records email bytes in a request that was sent.' };
  return { ok: true, reason: 'The digest matches and the record is consistent.' };
}
