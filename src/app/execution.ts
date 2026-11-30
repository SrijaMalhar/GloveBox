import type { ApprovalEnvelope } from '../core/gateway/gateway';
import type { ReaderCall } from '../ai/reader';
import type { PlannerResult } from '../ai/planner';
import type { PayloadInspection, EmailSource } from '../core/egress/inspect';
import type { RunResult } from '../core/interpreter/runtime';
import { RECEIPT_FORMAT, type DecisionEntry, type ExecutionRecord, type InferenceEntry, type Observed, type TimelineEntry } from '../core/receipt/receipt';
import { reviewProposal } from '../core/review/review';
import type { NetworkObservation, TripwireViolation } from './networkTripwire';
import type { World } from './world';

/** Everything the private Reader could see, for the payload inspector and the tripwire. */
export function emailSources(world: World): EmailSource[] {
  return world.inbox.map((e) => {
    const v = world.views.get(e.id);
    return { emailId: e.id, rawHtml: e.html, visibleText: v?.text ?? '', hidden: v?.scan.hiddenSpans.map((h) => h.text) ?? [] };
  });
}

let counter = 0;
function newRunId(now: Date): string {
  counter += 1;
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(16).slice(2, 10);
  return `run-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${String(counter).padStart(3, '0')}-${rand}`;
}

/**
 * Collects one run as it happens. Every timeline entry is stamped when the
 * event occurs, so the explainer and receipt show real times, not a script.
 */
export class RunRecorder {
  readonly runId: string;
  readonly startedAt: Date;
  private readonly t0: number;
  readonly timeline: TimelineEntry[] = [];
  readonly inference: InferenceEntry[] = [];
  readerMs = 0;
  plannerMs: number | null = null;
  policyMs: number | null = null;
  network: { observations: NetworkObservation[]; violations: TripwireViolation[] } = { observations: [], violations: [] };
  inspection: PayloadInspection | null = null;
  stoppedReason: string | null = null;
  /**
   * What the Reader returned before the evidence check, for the Live Firewall view.
   * Kept on the device and out of the receipt, because it is derived from email.
   */
  readonly readerRaw: { emailId: string; call: 'classify' | 'extract' | 'summarize'; kind?: string; data: unknown; source: string }[] = [];

  constructor(
    readonly origin: string,
    readonly request: string,
    now = new Date(),
  ) {
    this.startedAt = now;
    this.t0 = performance.now();
    this.runId = newRunId(now);
  }

  mark(stage: string, event: string, result: string, detail?: string): void {
    this.timeline.push({ at: new Date().toISOString(), ms: Math.round(performance.now() - this.t0), stage, event, result, ...(detail ? { detail } : {}) });
  }

  readerCall(c: ReaderCall): void {
    const observed: Observed = c.observed;
    this.inference.push({
      role: 'reader',
      operation: c.operation,
      model: c.model,
      requested: c.requested,
      localAvailability: c.localAvailability,
      cloudConsent: c.cloudConsent,
      reason: c.reason,
      observed,
      verified: Boolean(c.check?.verified && c.check.ok),
      ms: Math.round(c.ms),
      succeeded: c.succeeded,
      ...(c.error ? { error: c.error } : {}),
    });
    this.mark(
      'reader',
      c.succeeded ? `Reader ran ${observed === 'on_device' ? 'on this device' : observed === 'in_cloud' ? 'in the cloud, with consent' : 'somewhere unreported'}` : 'Reader result rejected',
      c.succeeded ? (observed === 'on_device' ? 'verified' : 'flagged') : 'blocked',
      `${c.operation}, ${c.model}, ${Math.round(c.ms)} ms${c.error ? `. ${c.error}` : ''}`,
    );
  }

  plannerCall(p: { model: string; observed: Observed; verified: boolean; ms: number; reason: string; succeeded: boolean; error?: string }): void {
    // Every attempt counts, so a retry shows up in the latency.
    this.plannerMs = (this.plannerMs ?? 0) + p.ms;
    this.inference.push({
      role: 'planner',
      operation: 'plan',
      model: p.model,
      requested: 'only_in_cloud',
      localAvailability: 'not used',
      cloudConsent: false,
      reason: p.reason,
      observed: p.observed,
      verified: p.verified,
      ms: Math.round(p.ms),
      succeeded: p.succeeded,
      ...(p.error ? { error: p.error } : {}),
    });
  }
}

export interface RecordInput {
  rec: RunRecorder;
  mode: 'live' | 'replay';
  readerKind: string;
  readerModel: string;
  fallbackReason: string | null;
  planned: (PlannerResult & { note?: string; rejected?: { issues: { message: string }[]; responseText?: string } }) | null;
  crossing: { sha256: string; controlSha256: string; bytes: number; emailFree: boolean; sent: boolean; body: string } | null;
  plannerDestination: string | null;
  tripwire: { installed: boolean; limitation: string | null; used: boolean };
  run: RunResult | null;
  policy: { version: string; mode: string };
  approvalOf: (proposalId: string) => DecisionEntry['approval'] | null;
  refused?: string | null;
}

export function buildRecord(i: RecordInput, now = new Date()): ExecutionRecord {
  const { rec, run } = i;
  const readerObserved = [...new Set(rec.inference.filter((x) => x.role === 'reader').map((x) => x.observed))] as Observed[];
  const fallbackObserved: Observed = i.mode === 'replay' ? 'replay' : 'rules';
  const evidenceRejected = run?.trace.filter((t) => t.kind === 'evidence_rejected') ?? [];
  const readerTrace = run?.trace.filter((t) => t.kind === 'reader') ?? [];
  const accepted = run?.trace.filter((t) => t.kind === 'reader' && t.call === 'extract').length ?? 0;

  const decisions: DecisionEntry[] = (run?.proposals ?? []).map((p) => {
    const review = reviewProposal(p);
    return {
      id: p.id,
      action: p.action,
      summary: review.values.map((v) => `${v.name}: ${v.value}`).join('; ').slice(0, 200),
      decision: p.decision,
      rules: [...new Set(p.decisive.map((d) => d.rule))],
      review: review.state,
      approval: p.decision === 'block' ? 'cannot be approved' : (i.approvalOf(p.id) ?? (p.decision === 'allow' ? 'not needed' : 'pending')),
    };
  });
  const approvals = decisions.map((d) => d.approval).filter((a) => a !== 'not needed' && a !== 'cannot be approved');
  const approval: ExecutionRecord['approval'] = approvals.length === 0 ? 'not needed' : approvals.every((a) => a === approvals[0]) ? (approvals[0] as ExecutionRecord['approval']) : 'mixed';

  const stopped = Boolean(rec.stoppedReason) || rec.network.violations.length > 0;
  const p = i.planned;
  const plannerObserved: Observed = !p ? 'not run' : p.source === 'in_cloud' ? (p.check?.observed ?? 'unknown') : 'built-in';
  const insp = rec.inspection;

  return {
    format: RECEIPT_FORMAT,
    runId: rec.runId,
    startedAt: rec.startedAt.toISOString(),
    finishedAt: now.toISOString(),
    mode: i.mode,
    origin: rec.origin,
    request: rec.request,
    reader: {
      kind: i.readerKind,
      model: i.readerModel,
      observed: readerObserved.length ? readerObserved : readerTrace.length ? [fallbackObserved] : ['not run'],
      calls: readerTrace.length,
      fallbackReason: i.fallbackReason,
    },
    planner: {
      model: p ? (p.source === 'in_cloud' ? p.model : 'built-in plan') : 'not run',
      observed: plannerObserved,
      verified: Boolean(p?.check?.verified),
      destination: i.crossing?.sent ? i.plannerDestination : null,
      sent: Boolean(i.crossing?.sent),
      requestBody: i.crossing?.body ?? '',
      requestSha256: i.crossing?.sha256 ?? '',
      controlSha256: i.crossing?.controlSha256 ?? '',
      emailFree: Boolean(i.crossing?.emailFree),
      requestBytes: i.crossing?.bytes ?? 0,
      responseBytes: p?.responseText !== undefined ? new TextEncoder().encode(p.responseText).length : null,
      rejected: p?.rejected ? p.rejected.issues.map((x) => x.message).join('; ') : null,
      note: p?.note ?? null,
    },
    egress: {
      measuredOn: 'the exact Planner request body, checked against every email’s HTML source, visible text, hidden text and earlier Reader output',
      totalRequestBytes: insp?.totalBytes ?? 0,
      rawEmailBytes: insp?.rawEmailBytes ?? 0,
      htmlBytes: insp?.htmlBytes ?? 0,
      hiddenInstructionBytes: insp?.hiddenInstructionBytes ?? 0,
      sanitizedStructuredBytes: insp?.readerOutputBytes ?? 0,
      fields: insp?.fields ?? [],
      permittedFieldsOnly: insp?.permittedFieldsOnly ?? true,
    },
    network: {
      tripwire: i.tripwire.used ? (i.tripwire.installed ? 'armed' : 'not installed') : 'not needed',
      limitation: i.tripwire.limitation,
      requestsDuringReading: rec.network.observations.length,
      violations: rec.network.violations.map((v) => ({ at: v.at, event: v.event, expected: v.expected, actual: v.actual, action: v.action, stopped: v.stopped })),
    },
    validation: {
      status: stopped ? 'stopped' : p?.rejected ? 'rejected' : 'passed',
      fieldsAccepted: Math.max(0, accepted),
      fieldsRejected: evidenceRejected.length,
      planIssues: p?.rejected?.issues.map((x) => x.message) ?? [],
      reasons: [...(rec.stoppedReason ? [rec.stoppedReason] : []), ...evidenceRejected.map((t) => (t.kind === 'evidence_rejected' ? `${t.emailId} ${t.field}: ${t.reason}` : ''))].slice(0, 20),
    },
    policy: { version: i.policy.version, mode: i.policy.mode, decisions },
    approval,
    outcome: i.refused ? 'refused' : stopped || run?.status === 'error' ? 'stopped' : 'completed',
    latencyMs: { total: Math.round(now.getTime() - rec.startedAt.getTime()), planner: rec.plannerMs === null ? null : Math.round(rec.plannerMs), reader: Math.round(rec.readerMs), interpreterAndPolicy: rec.policyMs === null ? null : Math.round(rec.policyMs) },
    inference: rec.inference,
    timeline: rec.timeline,
  };
}

/** Records an approval or decline on a finished record, so the receipt reflects it when sealed. */
/** Writes the approval envelope into the record, so the receipt proves exactly which payload was approved. */
export function attachEnvelope(record: ExecutionRecord, proposalId: string, envelope: ApprovalEnvelope): void {
  const d = record.policy.decisions.find((x) => x.id === proposalId);
  if (!d) return;
  d.envelope = envelope;
  record.timeline.push({
    at: new Date().toISOString(),
    ms: Math.round(Date.now() - new Date(record.startedAt).getTime()),
    stage: 'approval',
    event: envelope.executed ? `Gateway revalidated the approved ${envelope.action.replace(/_/g, ' ')}` : `Gateway refused the ${envelope.action.replace(/_/g, ' ')}`,
    result: envelope.executed ? 'accepted' : 'blocked',
    detail: `payload SHA-256 ${envelope.payloadSha256.slice(0, 16)}…, policy ${envelope.policyVersion}, nonce ${envelope.nonce.slice(0, 8)}…, expires ${envelope.expiresAt}`,
  } as ExecutionRecord['timeline'][number]);
}

export function applyApproval(record: ExecutionRecord, proposalId: string, status: 'approved' | 'declined'): void {
  const d = record.policy.decisions.find((x) => x.id === proposalId);
  if (!d || d.approval === 'cannot be approved') return;
  d.approval = status;
  record.timeline.push({ at: new Date().toISOString(), ms: Math.round(Date.now() - new Date(record.startedAt).getTime()), stage: 'approval', event: `You ${status} ${d.action.replace(/_/g, ' ')}`, result: status === 'approved' ? 'accepted' : 'held' });
  const open = record.policy.decisions.map((x) => x.approval).filter((a) => a !== 'not needed' && a !== 'cannot be approved');
  record.approval = open.length === 0 ? 'not needed' : open.every((a) => a === open[0]) ? (open[0] as ExecutionRecord['approval']) : 'mixed';
}
