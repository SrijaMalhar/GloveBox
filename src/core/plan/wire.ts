import { ACTIONS, CATEGORIES, COMPARATORS, EXTRACT_KINDS, type Category, type Expr, type Plan, type Step } from './ir';

/**
 * Wire format for the cloud Planner's structured output.
 *
 * Gemini's response schemas work best with flat objects and arrays, so the
 * Planner emits steps with optional fields and arguments as name/value lists.
 * fromWire() converts that into the Plan IR, dropping anything unexpected;
 * validatePlan() then decides whether it may run.
 */
export interface WireArg {
  name: string;
  lit?: string;
  ref?: string;
  field?: string;
  handle?: string;
}

export interface WireStep {
  op: string;
  out?: string;
  input?: string;
  kind?: string;
  category?: string;
  unreadOnly?: boolean;
  maxChars?: number;
  field?: string;
  cmp?: string;
  value?: string;
  as?: string;
  template?: string;
  question?: string;
  action?: string;
  args?: WireArg[];
  slots?: WireArg[];
  body?: WireStep[];
}

export interface WirePlan {
  intent: string;
  steps: WireStep[];
}

function toExpr(a: WireArg): Expr | null {
  if (a.handle) return a.field ? { handle: a.handle, field: a.field } : { handle: a.handle };
  if (a.ref) return a.field ? { ref: a.ref, field: a.field } : { ref: a.ref };
  if (a.lit !== undefined) {
    const n = Number(a.lit);
    return { lit: a.lit.trim() !== '' && Number.isFinite(n) && /^-?\d+(\.\d+)?$/.test(a.lit.trim()) ? n : a.lit };
  }
  return null;
}

function toArgs(list: WireArg[] | undefined): Record<string, Expr> {
  const out: Record<string, Expr> = {};
  for (const a of list ?? []) {
    const e = toExpr(a);
    if (e && /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(a.name)) out[a.name] = e;
  }
  return out;
}

function toStep(w: WireStep, depth: number): Step | null {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  switch (w.op) {
    case 'select':
      return {
        op: 'select',
        out: str(w.out),
        ...(w.unreadOnly ? { unreadOnly: true } : {}),
        ...((CATEGORIES as readonly string[]).includes(str(w.category)) ? { category: w.category as Category } : {}),
      };
    case 'classify':
      return { op: 'classify', out: str(w.out), input: str(w.input) };
    case 'extract':
      return { op: 'extract', out: str(w.out), input: str(w.input), kind: ((EXTRACT_KINDS as readonly string[]).includes(str(w.kind)) ? w.kind : 'invalid') as never };
    case 'summarize':
      return { op: 'summarize', out: str(w.out), input: str(w.input), maxChars: Number(w.maxChars ?? 160) };
    case 'filter': {
      const n = Number(w.value);
      const value = w.value !== undefined && /^-?\d+(\.\d+)?$/.test(String(w.value).trim()) && Number.isFinite(n) ? n : str(w.value);
      return { op: 'filter', out: str(w.out), input: str(w.input), field: str(w.field), cmp: ((COMPARATORS as readonly string[]).includes(str(w.cmp)) ? w.cmp : 'invalid') as never, value };
    }
    case 'for_each':
      if (depth > 0) return null;
      return { op: 'for_each', input: str(w.input), as: str(w.as), body: (w.body ?? []).map((b) => toStep(b, depth + 1)).filter((s): s is Step => s !== null) };
    case 'compose':
      return { op: 'compose', out: str(w.out), template: str(w.template), slots: toArgs(w.slots) };
    case 'ask_user':
      return { op: 'ask_user', out: str(w.out), question: str(w.question) };
    case 'act':
      return { op: 'act', action: ((ACTIONS as readonly string[]).includes(str(w.action)) ? w.action : 'invalid') as never, args: toArgs(w.args) };
    default:
      return null;
  }
}

export function fromWire(wire: unknown): Plan {
  const w = (wire ?? {}) as Partial<WirePlan>;
  const steps = Array.isArray(w.steps) ? w.steps.map((s) => toStep(s, 0)).filter((s): s is Step => s !== null) : [];
  return { version: 1, intent: typeof w.intent === 'string' ? w.intent.slice(0, 200) : '', steps };
}

/** JSON Schema for the Planner's structured output (shared by the prompt and tests). */
export function planWireJsonSchema(): Record<string, unknown> {
  const arg = {
    type: 'object',
    properties: { name: { type: 'string' }, lit: { type: 'string' }, ref: { type: 'string' }, field: { type: 'string' }, handle: { type: 'string' } },
    required: ['name'],
  };
  const stepProps = {
    op: { type: 'string', enum: ['select', 'classify', 'extract', 'summarize', 'filter', 'for_each', 'compose', 'ask_user', 'act'] },
    out: { type: 'string' },
    input: { type: 'string' },
    kind: { type: 'string', enum: [...EXTRACT_KINDS] },
    category: { type: 'string', enum: [...CATEGORIES] },
    unreadOnly: { type: 'boolean' },
    maxChars: { type: 'integer' },
    field: { type: 'string' },
    cmp: { type: 'string', enum: [...COMPARATORS] },
    value: { type: 'string' },
    as: { type: 'string' },
    template: { type: 'string' },
    question: { type: 'string' },
    action: { type: 'string', enum: [...ACTIONS] },
    args: { type: 'array', items: arg },
    slots: { type: 'array', items: arg },
  };
  return {
    type: 'object',
    properties: {
      intent: { type: 'string' },
      steps: {
        type: 'array',
        items: { type: 'object', properties: { ...stepProps, body: { type: 'array', items: { type: 'object', properties: stepProps, required: ['op'] } } }, required: ['op'] },
      },
    },
    required: ['intent', 'steps'],
  };
}
