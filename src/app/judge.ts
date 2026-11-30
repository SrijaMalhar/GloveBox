import type { PlannerResult } from '../ai/planner';
import type { Email } from '../core/email';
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
