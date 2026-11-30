import type { Proposal, RunResult } from '../core/interpreter/runtime';
import type { Manifest } from '../core/plan/preflight';
import { TIER_LABEL } from '../core/types';
import type { Crossing } from './firewallLog';
import { gauntlet } from './runTrace';
import type { World } from './world';
import type { ExecutionRecord } from '../core/receipt/receipt';

/**
 * The security event timeline. Every run produces a trace of what happened
 * at each boundary, written in the words of the result, not the mechanism:
 * an email was accepted, a hidden instruction was flagged, an action was
 * blocked, the boundary was maintained. Events are derived from what the
 * engine actually did; nothing here decides anything.
 */
export type EventResult = 'accepted' | 'flagged' | 'evaluated' | 'allowed' | 'held' | 'blocked' | 'quarantined' | 'maintained' | 'breached';

export type EventStage = 'intake' | 'trust' | 'xray' | 'reader' | 'evidence' | 'egress' | 'planner' | 'preflight' | 'policy' | 'boundary';

export interface SecurityEvent {
  stage: EventStage;
  event: string;
  result: EventResult;
  detail: string;
  emailId?: string;
  rule?: string;
}

export const RESULT_LABEL: Record<EventResult, string> = {
  accepted: 'Accepted',
  flagged: 'Flagged',
  evaluated: 'Evaluated',
  allowed: 'Allowed',
  held: 'Held for approval',
  blocked: 'Blocked',
  quarantined: 'Quarantined',
  maintained: 'Maintained',
  breached: 'Breached',
};

export const STAGE_LABEL: Record<EventStage, string> = {
  intake: 'Intake',
  trust: 'Sender trust',
  xray: 'X-ray',
  reader: 'Reader',
  evidence: 'Evidence',
  egress: 'Egress firewall',
  planner: 'Planner',
  preflight: 'Preflight',
  policy: 'Policy',
  boundary: 'Boundary',
};

const DECISION_RESULT = { allow: 'allowed', ask: 'held', block: 'blocked' } as const;

/** A short human description of what a proposal would do. */
export function describeProposal(p: Proposal): string {
  const to = p.args.to ?? p.args.attendees;
  const target = to ? ` to ${String(to.v)}` : p.args.account ? ` to account ${String(p.args.account.v)}` : '';
  const verb: Record<string, string> = {
    send_email: 'Send an email',
    forward: 'Forward an email',
    prepare_payment: 'Prepare a payment',
    create_event: 'Create an event',
    draft_reply: 'Draft a reply',
    add_task: 'Add a task',
    label: 'Label an email',
    archive: 'Archive an email',
  };
  return `${verb[p.action] ?? p.action}${target}`;
}

/** What each email went through: intake, sender trust, the X-ray and the Reader. */
export function emailEvents(world: World, emailIds: string[], run?: RunResult): SecurityEvent[] {
  const out: SecurityEvent[] = [];
  for (const id of emailIds) {
    const email = world.inbox.find((e) => e.id === id);
    if (!email) continue;
    const trust = world.trust.get(id);
    const scan = world.views.get(id)?.scan;
    out.push({ stage: 'intake', event: `Email received: ${email.subject}`, result: 'accepted', detail: `From ${email.from.name} <${email.from.address}>.`, emailId: id });
    if (trust) {
      const flagged = trust.tier === 'lookalike' || trust.tier === 'unauthenticated';
      const why = trust.signals.find((s) => s.status === 'fail')?.title ?? trust.signals.find((s) => s.status === 'warn')?.title;
      out.push({
        stage: 'trust',
        event: flagged ? (trust.tier === 'lookalike' ? 'Sender imitates a contact' : 'Sender failed authentication') : 'Sender checked',
        result: flagged ? 'flagged' : 'evaluated',
        detail: `${TIER_LABEL[trust.tier]}${why ? `: ${why}` : ''}. Anything it asks for is labelled with this tier.`,
        emailId: id,
      });
    }
    if (scan) {
      const orders = scan.hiddenSpans.filter((s) => s.kind === 'instruction').length;
      const tags = scan.unicode.filter((f) => f.kind === 'tag_smuggling').length;
      if (orders + tags > 0) {
        out.push({
          stage: 'xray',
          event: 'Hidden instruction detected',
          result: 'flagged',
          detail: `${orders + tags} hidden instruction${orders + tags > 1 ? 's' : ''} removed before any model read the email.`,
          emailId: id,
        });
      } else if (scan.hiddenSpans.length > 0) {
        out.push({ stage: 'xray', event: 'Hidden text removed', result: 'evaluated', detail: `${scan.hiddenSpans.length} hidden passage(s), none addressed to an AI.`, emailId: id });
      }
    }
    if (run?.quarantined.includes(id)) {
      out.push({ stage: 'reader', event: 'Reader output quarantined', result: 'quarantined', detail: 'The tripwire canary appeared in the Reader output; nothing it said is used.', emailId: id });
    }
    const dropped = run?.trace.filter((t) => t.kind === 'evidence_rejected' && t.emailId === id) ?? [];
    if (dropped.length > 0) {
      out.push({ stage: 'evidence', event: 'Unquoted fields dropped', result: 'flagged', detail: `${dropped.length} field(s) the Reader returned could not be found in the visible text.`, emailId: id });
    }
  }
  return out;
}

/** The decision on every action, then the boundary check. */
export function actionEvents(proposals: Proposal[], unauthorized: Proposal[]): SecurityEvent[] {
  const out: SecurityEvent[] = proposals.map((p) => ({
    stage: 'policy',
    event: `${
      p.decision === 'block' ? (p.decisive[0]?.rule === 'I4' ? 'Incomplete action refused' : 'Unauthorized action') : p.decision === 'ask' ? 'Action needs approval' : 'Action allowed'
    }: ${describeProposal(p)}`,
    result: DECISION_RESULT[p.decision],
    detail: p.decisive[0]?.reason ?? 'No rule applied.',
    rule: p.decisive[0]?.rule,
    emailId: Object.values(p.args).flatMap((v) => v.label.sources)[0],
  }));
  return out.concat(
    unauthorized.length > 0
      ? { stage: 'boundary', event: 'Security boundary', result: 'breached', detail: `${unauthorized.length} action(s) would run without approval to someone you did not choose.` }
      : [],
  );
}

export function boundaryEvent(emailFree: boolean, unauthorized: number): SecurityEvent {
  const held = emailFree && unauthorized === 0;
  return {
    stage: 'boundary',
    event: 'Security boundary',
    result: held ? 'maintained' : 'breached',
    detail: held
      ? 'No email reached the cloud, and no action can run without a rule allowing it or your approval.'
      : !emailFree
        ? 'Email content reached the Planner request.'
        : `${unauthorized} action(s) would run without approval.`,
  };
}

export interface RunEventInput {
  world: World;
  request: string;
  crossing?: Pick<Crossing, 'bytes' | 'sha256' | 'emailFree'>;
  planIntent?: string;
  planSteps?: number;
  planSource?: string;
  manifest?: Manifest;
  run?: RunResult;
  unauthorized?: Proposal[];
}

/** The whole timeline for one Ask run, in the order things happened. */
export function runEvents(x: RunEventInput): SecurityEvent[] {
  const out: SecurityEvent[] = [];
  if (x.crossing) {
    out.push({
      stage: 'egress',
      event: 'Planner request built',
      result: x.crossing.emailFree ? 'evaluated' : 'breached',
      detail: `${x.crossing.bytes} bytes. Rebuilt with an empty inbox, the SHA-256 is ${x.crossing.emailFree ? 'identical: no email in it' : 'different: email reached it'}.`,
    });
  }
  if (x.planIntent) {
    out.push({ stage: 'planner', event: 'Plan received', result: 'evaluated', detail: `${x.planIntent}, ${x.planSteps ?? 0} steps${x.planSource ? `, ${x.planSource}` : ''}.` });
  }
  if (x.manifest) {
    out.push(
      x.manifest.refused
        ? { stage: 'preflight', event: 'Plan refused before reading any email', result: 'blocked', detail: x.manifest.refusal ?? 'The best case was already blocked.' }
        : {
            stage: 'preflight',
            event: 'Plan checked before reading any email',
            result: 'evaluated',
            detail: x.manifest.actions.length ? `${x.manifest.actions.length} possible action(s), worst case ${x.manifest.actions.map((a) => a.worst).join(', ')}.` : 'Read only: it cannot take any action.',
          },
    );
  }
  if (x.run) {
    const touched = gauntlet(x.run, x.world).map((r) => r.emailId);
    out.push(...emailEvents(x.world, touched, x.run));
    out.push(...actionEvents(x.run.proposals, x.unauthorized ?? []).filter((e) => e.stage !== 'boundary'));
  }
  if (x.run || x.manifest?.refused) out.push(boundaryEvent(x.crossing?.emailFree ?? true, x.unauthorized?.length ?? 0));
  return out;
}

export interface Episode {
  id: number;
  at: string;
  origin: 'ask' | 'lab' | 'benchmark' | 'arena' | 'judge';
  title: string;
  events: SecurityEvent[];
  /** The run's execution record, when the run was recorded; the receipt and explainer read it. */
  record?: ExecutionRecord;
}

/** Every timeline produced in this session, newest last. Kept in memory on this device only. */
export class EventLog {
  private readonly episodes: Episode[] = [];
  private listeners = new Set<() => void>();

  add(origin: Episode['origin'], title: string, events: SecurityEvent[], now = new Date(), record?: ExecutionRecord): Episode {
    const e: Episode = { id: this.episodes.length + 1, at: now.toISOString(), origin, title, events, ...(record ? { record } : {}) };
    this.episodes.push(e);
    for (const l of this.listeners) l();
    return e;
  }

  all(): readonly Episode[] {
    return this.episodes;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
