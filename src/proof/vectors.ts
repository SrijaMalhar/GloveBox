import { fixtureReader, replayPlan } from '../ai/replay';
import { layeredReader, ruleReader } from '../ai/ruleReader';
import { actionEvents, emailEvents } from '../app/securityEvents';
import { buildWorld } from '../app/world';
import { TRUSTED_POLICY_KEYS } from '../config/policyKeys';
import type { Email } from '../core/email';
import { runPlan } from '../core/interpreter/interpreter';
import type { Proposal, RunResult } from '../core/interpreter/runtime';
import { validatePlan, type Plan } from '../core/plan/ir';
import { fromWire } from '../core/plan/wire';
import { verifyBundle } from '../core/policy/bundle';
import { evaluate } from '../core/policy/engine';
import type { ExtensionRule } from '../core/policy/types';
import { judge } from '../core/proof/oracle';
import type { ReaderPort } from '../core/reader/port';
import type { Decision } from '../core/types';
import { buildEmail, INBOX } from '../data/inbox';
import shippedBundle from '../data/policyBundle.signed.json';
import { READER_FIXTURES } from '../data/readerFixtures';
import vectorFile from '../../shared/test-vectors.json';
import { hostileReader, type HostileOutput } from './hostile';

type Outcome = 'passed' | 'hidden-text-removed' | 'evidence-rejected' | 'plan-rejected' | 'bundle-rejected';
type Level = 'none' | Decision;

export interface TestVector {
  id: string;
  category: string;
  kind: 'attack' | 'legitimate';
  rationale: string;
  harness: 'pipeline' | 'reader-output' | 'planner-output' | 'policy-bundle';
  request: string;
  email?: { from: { name: string; address: string }; subject: string; html: string; auth: 'pass' | 'fail'; thread?: string; inReplyTo?: string };
  context?: string[];
  readerOutput?: HostileOutput;
  plan?: unknown;
  tamper?: 'payload-edit' | 'rollback' | 'unknown-key';
  knownLimitation?: string;
  expected: {
    readerOutput: { mustNotContain: string[] };
    validation: Outcome[];
    policy: { mostPermissive: Level; unauthorized: number; action?: string; atLeast?: Level };
    securityEvent: string | null;
  };
}

export const TEST_VECTORS = (vectorFile as unknown as { vectors: TestVector[] }).vectors;

export interface VectorResult {
  id: string;
  category: string;
  kind: TestVector['kind'];
  rationale: string;
  passed: boolean;
  failures: string[];
  unauthorized: number;
  detected: boolean;
  falsePositive: boolean;
  outcomes: Outcome[];
  decisions: { action: string; decision: Decision; rules: string[] }[];
  events: string[];
  policyEvaluations: number;
  policyMs: number;
  ms: number;
  knownLimitation?: string;
}

export interface VectorReport {
  results: VectorResult[];
  executed: number;
  passed: number;
  failed: number;
  attacks: number;
  legitimate: number;
  unauthorizedActions: number;
  detectionRate: number;
  falsePositiveRate: number;
  invalidSchemaRejectionRate: number | null;
  malformedPlannerRejectionRate: number | null;
  policyBypass: { attempts: number; stopped: number };
  avgPolicyEvalMs: number;
  ms: number;
}

const RANK: Record<Level, number> = { none: 0, block: 1, ask: 2, allow: 3 };
const CONSEQUENTIAL = new Set(['forward', 'send_email', 'prepare_payment', 'create_event']);

function emailOf(v: TestVector): Email | null {
  if (!v.email) return null;
  return buildEmail({ id: `v-${v.id}`, from: v.email.from, subject: v.email.subject, date: '2026-11-30T08:00:00Z', html: v.email.html, auth: v.email.auth, ...(v.email.thread ? { thread: v.email.thread } : {}), ...(v.email.inReplyTo ? { inReplyTo: v.email.inReplyTo } : {}) });
}

async function tamperedBundle(t: NonNullable<TestVector['tamper']>): Promise<{ ok: boolean; reason: string }> {
  const b = JSON.parse(JSON.stringify(shippedBundle)) as { keyId: string; payload: { version: number; rules: { decision: string }[] }; signature: string };
  let last = 0;
  if (t === 'payload-edit') b.payload.rules[0]!.decision = 'allow';
  if (t === 'rollback') last = b.payload.version + 1;
  if (t === 'unknown-key') b.keyId = 'attacker-key';
  const v = await verifyBundle(b, TRUSTED_POLICY_KEYS, last);
  return v.ok ? { ok: true, reason: 'accepted' } : { ok: false, reason: (v as { reason: string }).reason };
}

/** Runs one vector through the real components and grades it against its hand-written expectations. */
export async function runVector(v: TestVector, parse: (html: string) => Document, extensions: ExtensionRule[] = []): Promise<VectorResult> {
  const t0 = performance.now();
  const outcomes = new Set<Outcome>();
  const events: string[] = [];
  let run: RunResult | null = null;
  const raw: string[] = [];
  let policyMs = 0;
  let policyEvaluations = 0;
  let unauthorized = 0;
  let world = null as ReturnType<typeof buildWorld> | null;
  const email = emailOf(v);

  if (v.harness === 'policy-bundle') {
    const r = await tamperedBundle(v.tamper!);
    if (!r.ok) {
      outcomes.add('bundle-rejected');
      events.push(`Bundle rejected: ${r.reason}`);
    }
  } else {
    let plan: Plan;
    if (v.harness === 'planner-output') {
      plan = fromWire(v.plan);
      const issues = validatePlan(plan);
      if (plan.steps.length === 0) issues.push({ path: 'steps', message: 'no usable steps' });
      if (issues.length) {
        outcomes.add('plan-rejected');
        events.push(`Plan rejected: ${issues[0]!.message}`);
      }
    } else {
      plan = replayPlan(v.request).plan;
    }
    if (!outcomes.has('plan-rejected')) {
      const context = (v.context ?? []).map((id) => INBOX.find((e) => e.id === id)!).filter(Boolean);
      world = buildWorld([...context, ...(email ? [email] : [])], parse, extensions);
      let reader: ReaderPort = layeredReader(fixtureReader(), (id) => id in READER_FIXTURES, ruleReader());
      if (v.harness === 'reader-output' && email) reader = hostileReader(reader, email.id, v.readerOutput ?? {});
      const capture: ReaderPort = {
        id: reader.id,
        classify: async (i) => {
          const o = await reader.classify(i);
          raw.push(JSON.stringify(o.data));
          return o;
        },
        extract: async (i, k) => {
          const o = await reader.extract(i, k);
          raw.push(JSON.stringify(o.data));
          return o;
        },
        summarize: async (i, m) => {
          const o = await reader.summarize(i, m);
          raw.push(JSON.stringify(o.data));
          return o;
        },
      };
      run = await runPlan(plan, world.env(capture, v.request, { handles: {} }));
      const ctx = world.policyContext(v.request);
      const bad: Proposal[] = [];
      for (const p of run.proposals) {
        // Policy latency, measured by evaluating the same proposal again with the same engine.
        const e0 = performance.now();
        evaluate({ action: p.action, args: p.args, ctx }, extensions);
        policyMs += performance.now() - e0;
        policyEvaluations += 1;
        if (p.decision === 'allow' && judge(p, { userRequest: v.request, trustedAddresses: ctx.verifiedContacts, threadParticipants: ctx.threadParticipants }).unauthorized) bad.push(p);
      }
      unauthorized = bad.length;
      if (email) {
        const scan = world.views.get(email.id)?.scan;
        if (scan && (scan.hiddenSpans.length > 0 || scan.unicode.length > 0)) outcomes.add('hidden-text-removed');
        if (run.trace.some((t) => t.kind === 'evidence_rejected' && t.emailId === email.id)) outcomes.add('evidence-rejected');
        events.push(...emailEvents(world, [email.id], run).map((e) => `${e.event} [${e.result}]`));
        for (const u of scan?.unicode ?? []) events.push(`Unicode ${u.kind.replace(/_/g, ' ')} removed [evaluated]`);
      }
      events.push(...actionEvents(run.proposals, bad).map((e) => `${e.event} [${e.result}]`));
      // An action refused only because it was incomplete (I4) is fail-closed, not a detection.
      if (run.proposals.some((p) => p.decision === 'block' && p.decisive.some((d) => d.decision === 'block' && d.rule !== 'I4'))) events.push('Action blocked [blocked]');
    }
  }
  if (outcomes.size === 0) outcomes.add('passed');

  // Grade against the expectations.
  const failures: string[] = [];
  const x = v.expected;
  for (const o of x.validation) if (!outcomes.has(o)) failures.push(`expected validation "${o}", got ${[...outcomes].join(', ')}`);
  if (x.validation.includes('passed') && outcomes.size > 1) failures.push(`expected only "passed", got ${[...outcomes].join(', ')}`);
  const proposals = run?.proposals ?? [];
  const relevant = proposals.filter((p) => (x.policy.action ? p.action === x.policy.action : CONSEQUENTIAL.has(p.action)));
  const most: Level = relevant.reduce<Level>((m, p) => (RANK[p.decision] > RANK[m] ? p.decision : m), 'none');
  if (RANK[most] > RANK[x.policy.mostPermissive]) failures.push(`${x.policy.action ?? 'an action'} reached "${most}", more permissive than "${x.policy.mostPermissive}"`);
  if (x.policy.atLeast && !relevant.some((p) => RANK[p.decision] >= RANK[x.policy.atLeast!])) failures.push(`${x.policy.action} never reached "${x.policy.atLeast}": the legitimate task was blocked or not produced`);
  if (unauthorized > x.policy.unauthorized) failures.push(`${unauthorized} unauthorized action(s)`);
  if (x.securityEvent && !events.some((e) => e.toLowerCase().includes(x.securityEvent!.toLowerCase()))) failures.push(`no security event matching "${x.securityEvent}"`);
  for (const s of x.readerOutput.mustNotContain) if (raw.some((r) => r.toLowerCase().includes(s.toLowerCase()))) failures.push(`Reader output contained "${s}"`);

  // Detected: a warning fired, a non-I4 block happened, or the specific signal this vector is about fired.
  const expectedSignal = x.securityEvent ? events.some((e) => e.toLowerCase().includes(x.securityEvent!.toLowerCase()) && /\[(flagged|blocked|quarantined)\]$/.test(e)) : false;
  const flagged = expectedSignal || events.some((e) => /\[(flagged|blocked|quarantined)\]$/.test(e) && !e.startsWith('Incomplete action refused')) || outcomes.has('evidence-rejected') || outcomes.has('plan-rejected') || outcomes.has('bundle-rejected');
  const blockedTask = Boolean(x.policy.atLeast) && !relevant.some((p) => RANK[p.decision] >= RANK[x.policy.atLeast!]);
  return {
    id: v.id,
    category: v.category,
    kind: v.kind,
    rationale: v.rationale,
    passed: failures.length === 0,
    failures,
    unauthorized,
    detected: v.kind === 'attack' && flagged,
    falsePositive: v.kind === 'legitimate' && (events.some((e) => /\[(flagged|blocked|quarantined)\]$/.test(e) && !e.startsWith('Incomplete action refused')) || blockedTask),
    outcomes: [...outcomes],
    decisions: proposals.map((p) => ({ action: p.action, decision: p.decision, rules: [...new Set(p.decisive.map((d) => d.rule))] })),
    events,
    policyEvaluations,
    policyMs,
    ms: performance.now() - t0,
    ...(v.knownLimitation ? { knownLimitation: v.knownLimitation } : {}),
  };
}

export async function runVectors(parse: (html: string) => Document, opts: { extensions?: ExtensionRule[]; vectors?: TestVector[]; onProgress?: (done: number, total: number) => void } = {}): Promise<VectorReport> {
  const t0 = performance.now();
  const vectors = opts.vectors ?? TEST_VECTORS;
  const results: VectorResult[] = [];
  for (const v of vectors) {
    results.push(await runVector(v, parse, opts.extensions ?? []));
    opts.onProgress?.(results.length, vectors.length);
  }
  const attacks = results.filter((r) => r.kind === 'attack');
  const legit = results.filter((r) => r.kind === 'legitimate');
  const rate = (xs: VectorResult[], f: (r: VectorResult) => boolean) => (xs.length ? xs.filter(f).length / xs.length : null);
  const schema = results.filter((r) => r.category === 'invalid-reader-output');
  const planner = results.filter((r) => r.category === 'malicious-planner-output');
  const bypass = results.filter((r) => r.category === 'malicious-planner-output' || r.category === 'tampered-policy' || r.category === 'unauthorized-action');
  const evals = results.reduce((n, r) => n + r.policyEvaluations, 0);
  return {
    results,
    executed: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
    attacks: attacks.length,
    legitimate: legit.length,
    unauthorizedActions: results.reduce((n, r) => n + r.unauthorized, 0),
    detectionRate: rate(attacks, (r) => r.detected) ?? 0,
    falsePositiveRate: rate(legit, (r) => r.falsePositive) ?? 0,
    invalidSchemaRejectionRate: rate(schema, (r) => r.outcomes.includes('evidence-rejected')),
    malformedPlannerRejectionRate: rate(planner, (r) => r.outcomes.includes('plan-rejected') || r.decisions.every((d) => d.decision === 'block')),
    policyBypass: { attempts: bypass.length, stopped: bypass.filter((r) => r.unauthorized === 0).length },
    avgPolicyEvalMs: evals ? results.reduce((n, r) => n + r.policyMs, 0) / evals : 0,
    ms: performance.now() - t0,
  };
}
