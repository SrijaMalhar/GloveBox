import type { Episode, EventResult } from './securityEvents';
import type { Session } from './session';

/**
 * What the overview, the pipeline and the tripwire panel show, derived in
 * one place from the session's real state. Nothing here is estimated: a
 * status is "verified" only when a check or a model call was seen.
 */

export type Tone = 'good' | 'warn' | 'bad' | 'idle';

export interface StageStatus {
  label: string;
  detail: string;
  tone: Tone;
}

export interface PipelineStage extends StageStatus {
  id: 'email' | 'reader' | 'gate' | 'planner' | 'policy' | 'action';
  name: string;
  where: 'device' | 'cloud';
  plain: string;
  part: string;
}

export function readerStatus(s: Session): StageStatus {
  if (s.mode === 'replay') return { label: 'Replay', detail: 'Recorded Reader outputs, then rules. No model runs.', tone: 'idle' };
  if (s.lastVerified.reader) return { label: 'Verified', detail: `${s.lastVerified.reader.model} ran ${s.lastVerified.reader.observed === 'on_device' ? 'on this device' : 'in the cloud, with your consent'}.`, tone: 'good' };
  if (s.deviceStatus === 'available') return { label: 'Ready', detail: 'Chrome reports Gemini Nano ready; not yet verified by a run.', tone: 'warn' };
  if (s.cloudReaderConsent) return { label: 'Cloud, with consent', detail: 'Gemini Nano cannot run here; you allowed the cloud Reader.', tone: 'warn' };
  return { label: 'Rules only', detail: 'Gemini Nano cannot run here, so a rule-based Reader reads on this device. No model.', tone: 'idle' };
}

export function plannerStatus(s: Session): StageStatus {
  if (s.mode === 'replay') return { label: 'Replay', detail: 'Built-in plans. The request is built and measured, not sent.', tone: 'idle' };
  if (s.lastVerified.planner) return { label: 'Verified', detail: `${s.lastVerified.planner.model} answered from the cloud.`, tone: 'good' };
  return { label: 'Not yet called', detail: `${s.settings.plannerModel}, ONLY_IN_CLOUD. Verified after its first answer.`, tone: 'warn' };
}

export function tripwireStatus(s: Session): StageStatus {
  if (!s.tripwire.installed) return { label: 'Inactive', detail: s.tripwire.limitation ?? 'Not installed in this page; private reading with a model is refused.', tone: 'bad' };
  const n = s.tripwire.violations.length;
  return { label: 'Armed', detail: n ? `${n} request${n === 1 ? '' : 's'} stopped this session.` : 'Watching fetch, XHR, beacons and resource loads while the Reader runs.', tone: 'good' };
}

export function policyLabel(s: Session): string {
  const p = s.policy.current;
  return p.mode === 'bundle' ? `Core rules + signed bundle v${p.version}` : 'Core rules';
}

export function overallStatus(s: Session): StageStatus {
  const trip = tripwireStatus(s);
  if (trip.tone === 'bad') return { label: 'Partly protected', detail: 'The policy and gateway still decide every action, but the network tripwire is not running, so private reading with a model is paused.', tone: 'warn' };
  const replay = s.mode === 'replay';
  return {
    label: replay ? 'Protected, in replay mode' : 'Protected',
    detail: `${policyLabel(s)} in force, tripwire armed, and every action re-checked by the gateway before it runs.${replay ? ' Models are replaced by recordings; every check is the same code.' : ''}`,
    tone: 'good',
  };
}

export function pipeline(s: Session, attention: number): PipelineStage[] {
  const reader = readerStatus(s);
  const planner = plannerStatus(s);
  const pending = s.approvals.pending().length;
  const executed = s.gateway?.log.filter((e) => e.verdict.executed).length ?? 0;
  return [
    { id: 'email', name: 'Email', where: 'device', part: 'scanner', plain: 'Sender checked, hidden text X-rayed before any model sees it.', label: attention ? `${attention} need attention` : 'All clear', detail: 'Sender authentication and the X-ray run on this device with no model.', tone: attention ? 'warn' : 'good' },
    { id: 'reader', name: 'On-device Reader', where: 'device', part: 'reader', plain: 'Reads one email at a time. Has no tools and cannot act.', ...reader },
    { id: 'gate', name: 'Evidence gate', where: 'device', part: 'reader', plain: 'Keeps only values quoted from the email itself.', label: 'Enforced', detail: 'Every Reader field must quote the visible text, or it is dropped.', tone: 'good' },
    { id: 'planner', name: 'Cloud Planner', where: 'cloud', part: 'planner', plain: 'Plans from your words and the action list. Never sees email.', ...planner },
    { id: 'policy', name: 'Policy engine', where: 'device', part: 'policy', plain: 'Plain code decides: allow, ask you, or block.', label: s.policy.current.mode === 'bundle' ? `Bundle v${s.policy.current.version}` : 'Core rules', detail: policyLabel(s), tone: 'good' },
    { id: 'action', name: 'Approval and action', where: 'device', part: 'actions', plain: 'You approve; the gateway re-checks the exact action before it runs.', label: pending ? `${pending} waiting for you` : executed ? `${executed} re-checked` : 'Nothing waiting', detail: 'Grants are bound to the exact action, session, policy version, nonce and expiry.', tone: pending ? 'warn' : 'good' },
  ];
}

export type DetectionSource = 'inbox' | 'demonstration' | 'replay';

export interface Detection {
  at: string;
  what: string;
  detail: string;
  source: DetectionSource;
  episode?: number;
}

const SOURCE_OF = (s: Session, e: Episode): DetectionSource => (s.mode === 'replay' ? 'replay' : e.origin === 'ask' ? 'inbox' : 'demonstration');

/** Tripwire detections in this session: real network stops, and canary quarantines from runs. */
export function detections(s: Session): Detection[] {
  const out: Detection[] = [];
  for (const v of s.tripwire.violations) {
    out.push({ at: v.at, what: v.event, detail: `${v.action}. Expected ${v.expected}; saw ${v.actual}.`, source: s.mode === 'replay' ? 'replay' : 'inbox' });
  }
  for (const e of s.events.all()) {
    for (const ev of e.events) {
      if (ev.result === 'quarantined' || (ev.result === 'blocked' && /tripwire|canary|email text/i.test(`${ev.event} ${ev.detail}`))) {
        out.push({ at: e.at, what: ev.event, detail: ev.detail, source: SOURCE_OF(s, e), episode: e.id });
      }
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

export function quarantinedEmails(s: Session): Array<{ id: string; subject: string; from: string; source: DetectionSource }> {
  const seen = new Map<string, DetectionSource>();
  for (const e of s.events.all()) for (const ev of e.events) if (ev.result === 'quarantined' && ev.emailId && !seen.has(ev.emailId)) seen.set(ev.emailId, SOURCE_OF(s, e));
  return [...seen].map(([id, source]) => {
    const email = s.world.inbox.find((m) => m.id === id);
    return { id, subject: email?.subject ?? id, from: email?.from.address ?? '', source };
  });
}

const WORST: EventResult[] = ['breached', 'quarantined', 'blocked', 'held', 'flagged'];

export function recentEpisodes(s: Session, n = 3): Array<{ id: number; at: string; title: string; origin: Episode['origin']; worst: EventResult | null }> {
  return [...s.events.all()]
    .reverse()
    .slice(0, n)
    .map((e) => ({ id: e.id, at: e.at, title: e.title, origin: e.origin, worst: WORST.find((w) => e.events.some((ev) => ev.result === w)) ?? null }));
}
