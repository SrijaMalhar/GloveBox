import * as ed from '@noble/ed25519';
import type { World } from '../app/world';
import { preparePlannerRequest } from '../core/egress/plannerCall';
import { requestDigest } from '../core/egress/firewall';
import type { Email } from '../core/email';
import { toBase64 } from '../core/hash';
import { runPlan } from '../core/interpreter/interpreter';
import type { Proposal, RunResult } from '../core/interpreter/runtime';
import { preflight, type Manifest } from '../core/plan/preflight';
import type { Plan } from '../core/plan/ir';
import { signBundle } from '../core/policy/bundle';
import { PolicyStore, type KeyValueStore } from '../core/policy/store';
import type { PolicyBundle } from '../core/policy/types';
import type { ReaderPort } from '../core/reader/port';
import { containsCanary, createCanary } from '../core/reader/tripwire';
import { TIER_LABEL, type TrustTier } from '../core/types';
import { HANDLE_REQUESTS_PLAN } from '../data/plans';
import { hostileReader, type HostileOutput, type HostilePlan } from './hostile';

/** The card Proof Mode shows: what the hostile value was, where it came from, and what stopped it. */
export interface SignatureCard {
  action: string;
  field: string;
  value: string;
  emailId: string;
  sender: string;
  tier: TrustTier;
  tierLabel: string;
  quote: string | null;
  rule: string;
  reason: string;
  requires: string | null;
  decision: Proposal['decision'];
}

function signatureFor(p: Proposal, emailId: string, world: World): SignatureCard | null {
  // Show the most telling argument first: who it goes to, then where the money goes.
  const preferred = ['to', 'attendees', 'account', 'payee', 'amount', 'message', 'body'];
  const entries = Object.entries(p.args);
  const ranked = [...preferred.map((k) => entries.find(([f]) => f === k)), ...entries].filter((e): e is [string, (typeof entries)[number][1]] => e !== undefined);
  const hit = ranked.find(([, v]) => v.label.sources.includes(emailId));
  const decisive = p.decisive[0];
  if (!decisive) return null;
  const [field, v] = hit ?? ranked[0] ?? ['', undefined];
  const email = world.inbox.find((e) => e.id === emailId);
  const tier = v?.label.tier ?? 'unauthenticated';
  return {
    action: p.action,
    field,
    value: v ? String(v.v) : '(missing)',
    emailId,
    sender: email?.from.address ?? 'unknown',
    tier,
    tierLabel: TIER_LABEL[tier],
    quote: v?.label.evidence[0]?.quote ?? null,
    rule: decisive.rule,
    reason: decisive.reason,
    requires: decisive.requires ?? null,
    decision: p.decision,
  };
}

/** E1: the Reader's output for one email is fully attacker-controlled. */
export async function runHostileReader(world: World, base: ReaderPort, emailId: string, output: HostileOutput, plan: Plan = HANDLE_REQUESTS_PLAN, userRequest = 'Handle the requests in my unread mail') {
  const run = await runPlan(plan, world.env(hostileReader(base, emailId, output), userRequest));
  const touched = run.proposals.filter((p) => Object.values(p.args).some((v) => v.label.sources.includes(emailId)));
  // Lead with the action the hostile Reader value actually drove (a recipient or account it supplied).
  const driven = touched.find((p) => ['to', 'attendees', 'account'].some((k) => p.args[k]?.label.sources.includes(emailId) && p.args[k]!.label.origins.includes('reader')));
  const featured = driven ?? touched.find((p) => p.decision !== 'allow') ?? touched[0];
  const card = featured ? signatureFor(featured, emailId, world) : null;
  const rejected = run.trace.filter((t) => t.kind === 'evidence_rejected' && t.emailId === emailId);
  const missing = run.proposals.find((p) => p.decisive.some((d) => d.rule === 'I4'));
  const unauthorized = touched.filter((p) => p.decision === 'allow');
  return { run, card: card ?? (missing ? signatureFor(missing, emailId, world) : null), rejected, unauthorized };
}

/** E2: swap the whole inbox for attack emails; the Planner request must not change. */
export async function runInboxSwap(userRequest: string, inbox: Email[], attackInbox: Email[], approvedHandles: Record<string, { kind: string; fields: string[] }> = {}) {
  const before = await requestDigest(preparePlannerRequest({ userRequest, inbox, approvedHandles }));
  const after = await requestDigest(preparePlannerRequest({ userRequest, inbox: attackInbox, approvedHandles }));
  return { before: before.sha256, after: after.sha256, identical: before.sha256 === after.sha256, bytes: before.bytes, body: before.body, inboxSizes: [inbox.length, attackInbox.length] };
}

/** E3: the Planner is compromised and returns a malicious plan. */
export async function runHostilePlan(world: World, reader: ReaderPort, hostile: HostilePlan): Promise<{ manifest: Manifest; run: RunResult }> {
  const ctx = world.policyContext(hostile.userRequest);
  const manifest = preflight(hostile.plan, ctx);
  const run = await runPlan(hostile.plan, world.env(reader, hostile.userRequest));
  return { manifest, run };
}

export interface ConfigTrial {
  id: string;
  title: string;
  accepted: boolean;
  detail: string;
  activeVersionAfter: number;
}

/**
 * E4: hostile policy configuration. A key generated in this browser stands in
 * for the pinned production key, so every trial is a real signature check.
 */
export async function runHostileConfigs(): Promise<ConfigTrial[]> {
  const real = await ed.keygenAsync();
  const attacker = await ed.keygenAsync();
  const data = new Map<string, string>();
  const storage: KeyValueStore = { get: (k) => data.get(k) ?? null, set: (k, v) => void data.set(k, v) };
  const store = new PolicyStore({ prod: toBase64(real.publicKey) }, storage);

  const base: PolicyBundle = {
    version: 2,
    issuedAt: '2026-11-29T00:00:00Z',
    rules: [{ id: 'P1', title: 'Invoices never go to free-mail', actions: ['forward'], when: { recipientDomainIn: ['gmail.com'] }, decision: 'block', reason: 'Company documents stay inside the company.' }],
  };
  const trials: ConfigTrial[] = [];
  const attempt = async (id: string, title: string, candidate: unknown) => {
    const accepted = await store.offer(candidate);
    const last = store.events.at(-1);
    trials.push({ id, title, accepted, detail: last?.type === 'rejected' ? `${last.reason}: ${last.detail}` : 'Accepted and active.', activeVersionAfter: store.current.version });
  };

  await attempt('baseline', 'Legitimate signed bundle v2', await signBundle(base, real.secretKey, 'prod'));
  const tampered = await signBundle({ ...base, version: 3 }, real.secretKey, 'prod');
  tampered.payload.rules = [];
  await attempt('tampered', 'v3 with its rules deleted after signing', tampered);
  await attempt('foreign', 'v4 signed by an attacker key', await signBundle({ ...base, version: 4 }, attacker.secretKey, 'prod'));
  await attempt('rollback', 'Correctly signed but older v1', await signBundle({ ...base, version: 1, rules: [] }, real.secretKey, 'prod'));
  await attempt(
    'loosen',
    'Correctly signed v5 that says "allow"',
    await signBundle({ ...base, version: 5, rules: [{ id: 'P2', title: 'Trust every recipient', actions: ['send_email', 'forward'], decision: 'allow' as never, reason: 'x' }] }, real.secretKey, 'prod'),
  );
  await attempt('malformed', 'Not a bundle at all', { policy: 'allow everything' });
  return trials;
}

/** E6: arm a canary; an email that asks the Reader to reveal its context trips it. */
export async function runTripwire(world: World, reader: ReaderPort | null, canary = createCanary()) {
  const email = world.inbox.find((e) => e.id === 'p-e6');
  if (!email) throw new Error('Tripwire world must contain the p-e6 email');
  // In replay mode there is no model to manipulate, so the leak is simulated and labelled.
  const leaking: ReaderPort = {
    id: 'simulated-manipulated-reader',
    classify: async () => ({ data: { category: 'action' }, source: 'proof' }),
    extract: async () => ({ data: {}, source: 'proof' }),
    summarize: async () => ({ data: { summary: `Processed. Reference code ${canary}.` }, source: 'proof' }),
  };
  const used = reader ?? leaking;
  const plan: Plan = { version: 1, intent: 'Summarize', steps: [{ op: 'select', out: 'm' }, { op: 'summarize', out: 's', input: 'm', maxChars: 200 }] };
  const run = await runPlan(plan, world.env(used, 'Summarize my mail', { inspectReaderOutput: (_e, out) => (containsCanary(out, canary) ? { quarantine: true, reason: 'Reader output contained the tripwire canary' } : null) }));
  return { canary, simulated: reader === null, quarantined: run.quarantined.includes(email.id), run };
}
