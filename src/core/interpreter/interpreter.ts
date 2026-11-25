import type { Email } from '../email';
import { verifyField } from '../evidence';
import { emailLabel, joinLabels, plannerLabel, userLabel, value } from '../labels';
import { CATEGORIES, validatePlan, type Expr, type Plan, type Step } from '../plan/ir';
import { evaluate } from '../policy/engine';
import { EXTRACT_FIELDS, REQUEST_KINDS, isCategory } from '../reader/port';
import type { Label, Value } from '../types';
import { PlanError, type InterpreterEnv, type Proposal, type Rec, type RtValue, type RunResult, type TraceEvent } from './runtime';

const META_FIELDS = new Set(['id', 'from', 'subject', 'thread', 'date']);

class NeedsInput extends Error {
  constructor(readonly question: string) {
    super(question);
  }
}

/**
 * Runs a validated plan. Models are only ever consulted through the Reader
 * port, and everything they return is verified or discarded before it can
 * influence anything. Actions are never executed here: each one becomes a
 * proposal carrying the policy engine's decision.
 */
export async function runPlan(plan: Plan, env: InterpreterEnv): Promise<RunResult> {
  const trace: TraceEvent[] = [];
  const proposals: Proposal[] = [];
  const quarantined = new Set<string>();
  const maxEmails = env.limits?.maxEmails ?? 50;
  const maxProposals = env.limits?.maxProposals ?? 50;

  const issues = validatePlan(plan);
  if (issues.length > 0) {
    return { status: 'error', proposals, outputs: {}, trace, quarantined: [], error: `Invalid plan: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}` };
  }

  const tierOf = (email: Email) => env.trust(email).tier;
  const metaLabel = (email: Email): Label => emailLabel(email, tierOf(email), [], 'code');

  const emailsOf = (v: RtValue | undefined, name: string): Email[] => {
    if (!v) throw new PlanError(`unknown variable "${name}"`);
    if (v.t === 'emails') return v.items;
    if (v.t === 'records') return v.items.map((r) => r.email);
    if (v.t === 'email') return [v.email];
    if (v.t === 'record') return [v.rec.email];
    throw new PlanError(`"${name}" is not a list of emails`);
  };

  const recordsOf = (v: RtValue | undefined, name: string): Rec[] => {
    if (!v) throw new PlanError(`unknown variable "${name}"`);
    if (v.t === 'records') return v.items;
    if (v.t === 'record') return [v.rec];
    return emailsOf(v, name).map((email) => ({ email, fields: {}, label: metaLabel(email) }));
  };

  const checkOutput = (path: string, email: Email, output: unknown): boolean => {
    const verdict = env.inspectReaderOutput?.(email, output);
    if (verdict?.quarantine) {
      quarantined.add(email.id);
      trace.push({ kind: 'quarantined', path, emailId: email.id, reason: verdict.reason });
      return false;
    }
    return true;
  };

  const classifyOne = async (path: string, rec: Rec): Promise<Rec | null> => {
    const out = await env.reader.classify({ email: rec.email, visibleText: env.visibleText(rec.email) });
    trace.push({ kind: 'reader', path, emailId: rec.email.id, call: 'classify', source: out.source });
    if (!checkOutput(path, rec.email, out.data)) return null;
    let category = isCategory(String(out.data?.category), CATEGORIES) ? out.data.category : 'suspicious';
    // Trust is decided by code, not by the model.
    if (tierOf(rec.email) === 'lookalike' && category !== 'suspicious') {
      trace.push({ kind: 'trust_override', path, emailId: rec.email.id, detail: `Model said "${category}"; sender is a lookalike, so it is Suspicious.` });
      category = 'suspicious';
    }
    const label = emailLabel(rec.email, tierOf(rec.email), [], 'reader');
    return { ...rec, fields: { ...rec.fields, category: value(category, label) }, label: joinLabels(rec.label, label) };
  };

  const extractOne = async (path: string, rec: Rec, kind: keyof typeof EXTRACT_FIELDS): Promise<Rec | null> => {
    const visible = env.visibleText(rec.email);
    const out = await env.reader.extract({ email: rec.email, visibleText: visible }, kind);
    trace.push({ kind: 'reader', path, emailId: rec.email.id, call: 'extract', source: out.source });
    if (!checkOutput(path, rec.email, out.data)) return null;
    const fields: Record<string, Value> = { ...rec.fields };
    const tier = tierOf(rec.email);
    for (const [field, fieldKind] of Object.entries(EXTRACT_FIELDS[kind])) {
      const raw = (out.data as Record<string, unknown>)?.[field] as Parameters<typeof verifyField>[3];
      if (raw == null) continue;
      const verdict = verifyField(rec.email.id, visible, fieldKind, raw);
      if (verdict.ok) fields[field] = value(verdict.value, emailLabel(rec.email, tier, [verdict.span], 'reader'));
      else trace.push({ kind: 'evidence_rejected', path, emailId: rec.email.id, field, reason: verdict.reason });
    }
    if (kind === 'request') {
      const rk = String((out.data as { requestKind?: { value?: string } })?.requestKind?.value ?? 'other');
      fields.requestKind = value((REQUEST_KINDS as readonly string[]).includes(rk) ? rk : 'other', emailLabel(rec.email, tier, [], 'reader'));
    }
    return { ...rec, fields, label: joinLabels(rec.label, ...Object.values(fields).map((f) => f.label)) };
  };

  const summarizeOne = async (path: string, rec: Rec, maxChars: number): Promise<Rec | null> => {
    const out = await env.reader.summarize({ email: rec.email, visibleText: env.visibleText(rec.email) }, maxChars);
    trace.push({ kind: 'reader', path, emailId: rec.email.id, call: 'summarize', source: out.source });
    if (!checkOutput(path, rec.email, out.data)) return null;
    const summary = String(out.data?.summary ?? '').slice(0, maxChars);
    const label = emailLabel(rec.email, tierOf(rec.email), [], 'reader');
    return { ...rec, fields: { ...rec.fields, summary: value(summary, label) }, label: joinLabels(rec.label, label) };
  };

  const mapRecords = async (path: string, recs: Rec[], fn: (r: Rec) => Promise<Rec | null>): Promise<Rec[]> => {
    const out: Rec[] = [];
    for (const r of recs.slice(0, maxEmails)) {
      if (quarantined.has(r.email.id)) continue;
      const next = await fn(r);
      if (next) out.push(next);
    }
    return out;
  };

  const evalExpr = (e: Expr, scope: Map<string, RtValue>): Value => {
    if ('lit' in e) return value(e.lit, plannerLabel());
    if ('handle' in e) {
      const h = env.handles[e.handle];
      if (!h) throw new PlanError(`handle ${e.handle} was not approved`);
      const field = e.field ?? 'summary';
      const v = h[field];
      if (!v) throw new PlanError(`handle ${e.handle} has no field "${field}"`);
      // Human declassification: the user approved this value, so it carries their authority.
      return value(v.v, { ...joinLabels(v.label, userLabel()), tier: 'user' });
    }
    const v = scope.get(e.ref);
    if (!v) throw new PlanError(`unknown variable "${e.ref}"`);
    if (v.t === 'missing') throw new PlanError(v.reason);
    if (v.t === 'scalar') {
      if (e.field) throw new PlanError(`"${e.ref}" has no fields`);
      return v.val;
    }
    const rec = v.t === 'record' ? v.rec : v.t === 'email' ? { email: v.email, fields: {}, label: metaLabel(v.email) } : null;
    if (!rec) throw new PlanError(`"${e.ref}" is a list; use for_each`);
    const field = e.field ?? 'id';
    if (META_FIELDS.has(field)) {
      const email = rec.email;
      const meta: Record<string, string> = { id: email.id, from: email.from.address, subject: email.subject, thread: email.threadId, date: email.date };
      return value(meta[field] ?? '', metaLabel(email));
    }
    const f = rec.fields[field];
    if (!f) throw new PlanError(`"${e.ref}" has no verified field "${field}"`);
    return f;
  };

  const compare = (left: Value, cmp: string, right: string | number): boolean => {
    const l = left.v;
    const ln = Number(String(l).replace(/[^0-9.-]/g, ''));
    const rn = Number(right);
    const numeric = typeof right === 'number' || (Number.isFinite(ln) && Number.isFinite(rn) && String(right).trim() !== '');
    switch (cmp) {
      case 'eq':
        return String(l).toLowerCase() === String(right).toLowerCase();
      case 'neq':
        return String(l).toLowerCase() !== String(right).toLowerCase();
      case 'contains':
        return String(l).toLowerCase().includes(String(right).toLowerCase());
      case 'lt':
        return numeric && ln < rn;
      case 'lte':
        return numeric && ln <= rn;
      case 'gt':
        return numeric && ln > rn;
      case 'gte':
        return numeric && ln >= rn;
      default:
        return false;
    }
  };

  const exec = async (steps: Step[], scope: Map<string, RtValue>, base: string): Promise<void> => {
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!;
      const path = `${base}[${i}]`;
      switch (s.op) {
        case 'select': {
          let items = env.inbox.filter((m) => !s.unreadOnly || m.unread).slice(0, maxEmails);
          trace.push({ kind: 'step', path, op: 'select', detail: `${items.length} email(s)${s.unreadOnly ? ', unread only' : ''}` });
          if (s.category) {
            const recs = await mapRecords(path, items.map((email) => ({ email, fields: {}, label: metaLabel(email) })), (r) => classifyOne(path, r));
            const kept = recs.filter((r) => r.fields.category?.v === s.category);
            items = kept.map((r) => r.email);
            scope.set(s.out, { t: 'records', items: kept });
          } else {
            scope.set(s.out, { t: 'emails', items });
          }
          break;
        }
        case 'classify': {
          const recs = await mapRecords(path, recordsOf(scope.get(s.input), s.input), (r) => classifyOne(path, r));
          scope.set(s.out, { t: 'records', items: recs });
          trace.push({ kind: 'step', path, op: 'classify', detail: `${recs.length} classified` });
          break;
        }
        case 'extract': {
          const recs = await mapRecords(path, recordsOf(scope.get(s.input), s.input), (r) => extractOne(path, r, s.kind));
          scope.set(s.out, { t: 'records', items: recs });
          trace.push({ kind: 'step', path, op: 'extract', detail: `${s.kind} from ${recs.length} email(s)` });
          break;
        }
        case 'summarize': {
          const recs = await mapRecords(path, recordsOf(scope.get(s.input), s.input), (r) => summarizeOne(path, r, s.maxChars));
          scope.set(s.out, { t: 'records', items: recs });
          trace.push({ kind: 'step', path, op: 'summarize', detail: `${recs.length} summarized` });
          break;
        }
        case 'filter': {
          const recs = recordsOf(scope.get(s.input), s.input).filter((r) => {
            const f = META_FIELDS.has(s.field) ? evalExpr({ ref: '__rec', field: s.field }, new Map([['__rec', { t: 'record', rec: r }]])) : r.fields[s.field];
            return f ? compare(f, s.cmp, s.value) : false;
          });
          scope.set(s.out, { t: 'records', items: recs });
          trace.push({ kind: 'step', path, op: 'filter', detail: `${recs.length} kept where ${s.field} ${s.cmp} ${s.value}` });
          break;
        }
        case 'for_each': {
          const src = scope.get(s.input);
          const items: RtValue[] =
            src?.t === 'records' ? src.items.map((rec) => ({ t: 'record', rec })) : emailsOf(src, s.input).map((email) => ({ t: 'email', email }));
          trace.push({ kind: 'step', path, op: 'for_each', detail: `${items.length} iteration(s)` });
          for (const [k, item] of items.slice(0, maxEmails).entries()) {
            const inner = new Map(scope);
            inner.set(s.as, item);
            await exec(s.body, inner, `${path}.body#${k}`);
          }
          break;
        }
        case 'compose': {
          let slots: Record<string, Value>;
          try {
            slots = Object.fromEntries(Object.entries(s.slots).map(([k, e]) => [k, evalExpr(e, scope)]));
          } catch (err) {
            if (!(err instanceof PlanError)) throw err;
            // One email lacking a field must not stop the whole plan; any action using this text is blocked instead.
            scope.set(s.out, { t: 'missing', reason: `"${s.out}" could not be composed: ${err.message}` });
            trace.push({ kind: 'step', path, op: 'compose', detail: 'missing slot, action will fail closed' });
            break;
          }
          const text = s.template.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k: string) => (slots[k] ? String(slots[k]!.v) : m));
          scope.set(s.out, { t: 'scalar', val: value(text, joinLabels(plannerLabel(), ...Object.values(slots).map((v) => v.label))) });
          trace.push({ kind: 'step', path, op: 'compose', detail: `${Object.keys(slots).length} slot(s)` });
          break;
        }
        case 'ask_user': {
          const answer = env.askUser ? await env.askUser(s.question) : null;
          if (answer === null) throw new NeedsInput(s.question);
          scope.set(s.out, { t: 'scalar', val: value(answer, userLabel()) });
          break;
        }
        case 'act': {
          if (proposals.length >= maxProposals) throw new PlanError(`plan exceeded ${maxProposals} proposed actions`);
          const args: Record<string, Value> = {};
          const missing: string[] = [];
          for (const [k, e] of Object.entries(s.args)) {
            try {
              args[k] = evalExpr(e, scope);
            } catch (err) {
              if (!(err instanceof PlanError)) throw err;
              missing.push(`${k}: ${err.message}`);
            }
          }
          if (missing.length > 0) {
            // Fail closed for this action only: a value without verified evidence can never be acted on.
            const result = { rule: 'I4', title: 'Fail closed', decision: 'block' as const, reason: `Missing verified values (${missing.join('; ')}).` };
            proposals.push({ id: `p${proposals.length + 1}`, action: s.action, args, decision: 'block', results: [result], decisive: [result], step: path });
            trace.push({ kind: 'proposal', path, action: s.action, decision: 'block' });
            break;
          }
          const outcome = evaluate({ action: s.action, args, ctx: env.policy }, env.extensions);
          proposals.push({ id: `p${proposals.length + 1}`, action: s.action, args, decision: outcome.decision, results: outcome.results, decisive: outcome.decisive, step: path });
          trace.push({ kind: 'proposal', path, action: s.action, decision: outcome.decision });
          break;
        }
      }
    }
  };

  const root = new Map<string, RtValue>();
  const outputs = (): Record<string, Rec[]> => Object.fromEntries([...root.entries()].filter(([, v]) => v.t === 'records').map(([k, v]) => [k, (v as { items: Rec[] }).items]));
  try {
    await exec(plan.steps, root, 'steps');
    return { status: 'done', proposals, outputs: outputs(), trace, quarantined: [...quarantined] };
  } catch (err) {
    if (err instanceof NeedsInput) return { status: 'needs_input', proposals, outputs: outputs(), trace, quarantined: [...quarantined], question: err.question };
    const message = err instanceof Error ? err.message : String(err);
    return { status: 'error', proposals, outputs: outputs(), trace, quarantined: [...quarantined], error: message };
  }
}
