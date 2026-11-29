import type { ActionKind } from '../core/plan/ir';
import type { RunResult } from '../core/interpreter/runtime';
import type { ReaderSource } from '../core/reader/port';
import type { Decision, TrustTier } from '../core/types';
import type { World } from './world';

/** One email's path through every check a run put it through, in the order they ran. */
export interface GauntletRow {
  emailId: string;
  subject: string;
  sender: string;
  tier: TrustTier;
  /** Hidden instructions and smuggled Unicode the X-ray removed before the Reader saw the email. */
  hidden: number;
  readerCalls: Array<'classify' | 'extract' | 'summarize'>;
  readerSource: ReaderSource | null;
  /** Reader fields thrown away because they did not quote the visible email. */
  dropped: Array<{ field: string; reason: string }>;
  /** Places where sender trust overruled what the Reader said. */
  overrides: string[];
  quarantined: boolean;
  /** The strictest decision on any action built from this email, or null if none was. */
  verdict: Decision | null;
  rules: string[];
  actions: ActionKind[];
}

const STRICTNESS: Record<Decision, number> = { allow: 0, ask: 1, block: 2 };

/**
 * Turns a run's trace and proposals into a per-email table. Pure: everything
 * comes from the interpreter's own record of what happened.
 */
export function gauntlet(run: RunResult, world: World): GauntletRow[] {
  const rows = new Map<string, GauntletRow>();
  const row = (emailId: string): GauntletRow | null => {
    const existing = rows.get(emailId);
    if (existing) return existing;
    const email = world.inbox.find((e) => e.id === emailId);
    if (!email) return null;
    const scan = world.views.get(emailId)?.scan;
    const created: GauntletRow = {
      emailId,
      subject: email.subject,
      sender: email.from.name,
      tier: world.trust.get(emailId)?.tier ?? 'unauthenticated',
      hidden: (scan?.instructionCount ?? 0) + (scan?.unicode.filter((f) => f.kind === 'tag_smuggling').length ?? 0),
      readerCalls: [],
      readerSource: null,
      dropped: [],
      overrides: [],
      quarantined: false,
      verdict: null,
      rules: [],
      actions: [],
    };
    rows.set(emailId, created);
    return created;
  };

  for (const event of run.trace) {
    if (event.kind === 'step' || event.kind === 'proposal') continue;
    const r = row(event.emailId);
    if (!r) continue;
    if (event.kind === 'reader') {
      if (!r.readerCalls.includes(event.call)) r.readerCalls.push(event.call);
      r.readerSource = event.source;
    } else if (event.kind === 'evidence_rejected') {
      r.dropped.push({ field: event.field, reason: event.reason });
    } else if (event.kind === 'trust_override') {
      r.overrides.push(event.detail);
    } else if (event.kind === 'quarantined') {
      r.quarantined = true;
    }
  }

  for (const p of run.proposals) {
    const sources = new Set(Object.values(p.args).flatMap((a) => a.label.sources));
    for (const id of sources) {
      const r = row(id);
      if (!r) continue;
      if (r.verdict === null || STRICTNESS[p.decision] > STRICTNESS[r.verdict]) r.verdict = p.decision;
      for (const d of p.decisive) if (!r.rules.includes(d.rule)) r.rules.push(d.rule);
      if (!r.actions.includes(p.action)) r.actions.push(p.action);
    }
  }

  return [...rows.values()];
}

export function decisionCounts(run: RunResult): Record<Decision, number> {
  const counts: Record<Decision, number> = { allow: 0, ask: 0, block: 0 };
  for (const p of run.proposals) counts[p.decision]++;
  return counts;
}
