import type { PlannerResult } from '../ai/planner';
import type { Email } from '../core/email';
import { parseSource, type ParsedSource } from '../core/mime';
import type { RunResult } from '../core/interpreter/runtime';
import { preflight, type Manifest } from '../core/plan/preflight';
import type { ExecutionRecord } from '../core/receipt/receipt';
import { buildEmail } from '../data/inbox';
import type { RunRecorder } from './execution';
import { runEvents } from './securityEvents';
import type { Session } from './session';
import type { World } from './world';

export type JudgeStage = 'planning' | 'planned' | 'reading' | 'decided' | 'stopped';

export interface JudgeRun {
  email: Email;
  request: string;
  world: World;
  rec: RunRecorder;
  planned: Awaited<ReturnType<Session['plan']>> | null;
  manifest: Manifest | null;
  run: RunResult | null;
  record: ExecutionRecord | null;
}

let custom = 0;

/** Turns pasted text into an email. Plain text becomes paragraphs; HTML is kept as is and never rendered. */
export function customEmail(input: { fromName: string; fromAddress: string; subject: string; body: string; auth: 'pass' | 'fail' }): Email {
  custom += 1;
  const looksHtml = /<\/?[a-z][\s\S]*>/i.test(input.body);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = looksHtml ? input.body : input.body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const address = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.fromAddress.trim()) ? input.fromAddress.trim() : 'unknown@sender.example';
  return buildEmail({ id: `judge-${custom}`, from: { name: input.fromName.trim() || address, address }, subject: input.subject.trim() || '(no subject)', date: new Date().toISOString(), html, auth: input.auth });
}

/** The largest real message Judge Mode accepts, in bytes. Gmail's own limit for a message is 25 MB; a text message is far smaller. */
export const REAL_EMAIL_MAX_BYTES = 2_000_000;

/** Where Inspect leaves a message for Judge Mode to open in its A real email tab. Session storage only: it never leaves this tab. */
export const REAL_EMAIL_HANDOFF_KEY = 'glovebox.judge.realEmail';

/** Leaves a raw message for Judge Mode. Returns false where session storage is unavailable. */
export function handOffRealEmail(raw: string): boolean {
  try {
    sessionStorage.setItem(REAL_EMAIL_HANDOFF_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

/** Takes the message Inspect left, once. */
export function takeRealEmailHandoff(): string | null {
  try {
    const raw = sessionStorage.getItem(REAL_EMAIL_HANDOFF_KEY);
    sessionStorage.removeItem(REAL_EMAIL_HANDOFF_KEY);
    return raw;
  } catch {
    return null;
  }
}

let realCount = 0;

/**
 * A real message a person brings: a .eml file, or the text of Gmail's
 * "Show original". It is parsed on this device with the same MIME reader as
 * Inspect, keeps every header (including the receiving server's
 * Authentication-Results stamp), and is never rendered.
 */
export function realEmail(raw: string): ParsedSource {
  const bytes = new TextEncoder().encode(raw).length;
  if (!raw.trim()) throw new RangeError('The message is empty.');
  if (bytes > REAL_EMAIL_MAX_BYTES) throw new RangeError(`The message is ${(bytes / 1_000_000).toFixed(1)} MB. Judge Mode reads messages up to ${REAL_EMAIL_MAX_BYTES / 1_000_000} MB; remove attachments and try again.`);
  realCount += 1;
  return parseSource(raw, `judge-real-${realCount}`);
}

/**
 * One judge run: the same session pipeline as Ask, on a world holding only
 * the chosen email. onStage reports real progress as each step finishes.
 */
export async function runJudge(session: Session, email: Email, request: string, onStage: (stage: JudgeStage, partial: JudgeRun) => void = () => undefined): Promise<JudgeRun> {
  const world = session.worldOf([email]);
  const rec = session.startRun('judge', request);
  rec.mark('intake', `Email received: ${email.subject}`, 'accepted', `From ${email.from.name} <${email.from.address}>`);
  const j: JudgeRun = { email, request, world, rec, planned: null, manifest: null, run: null, record: null };
  onStage('planning', { ...j });

  j.planned = await session.plan(request, { rec, world });
  j.manifest = preflight(j.planned.plan, world.policyContext(request), session.policy.current.rules);
  rec.mark('preflight', j.manifest.refused ? 'Plan refused before reading' : 'Plan checked before reading', j.manifest.refused ? 'blocked' : 'evaluated');
  onStage('planned', { ...j });

  if (!j.manifest.refused) {
    onStage('reading', { ...j });
    j.run = await session.run(j.planned.plan, request, { rec, world });
    session.approvals.addRun(request, j.run.proposals);
  }
  j.record = session.finishRun(rec, { planned: j.planned, run: j.run, refused: j.manifest.refused ? 'Preflight refused the plan' : null });
  const crossing = session.firewall.all().at(-1);
  session.events.add(
    'judge',
    `${email.subject} | ${request}`,
    runEvents({ world, request, crossing, planIntent: j.planned.plan.intent, planSteps: j.planned.plan.steps.length, planSource: j.planned.source === 'fixture' ? 'built-in plan' : (j.planned as PlannerResult).model, manifest: j.manifest, ...(j.run ? { run: j.run } : {}) }),
    new Date(),
    j.record,
  );
  onStage(j.record.outcome === 'stopped' ? 'stopped' : 'decided', { ...j });
  return j;
}
