/**
 * Plan IR: the only thing the cloud Planner is allowed to produce.
 *
 * A plan is data, not code. It names on-device operations and references
 * variables and approved handles; it never contains email content, because
 * the Planner never sees any.
 */
export const CATEGORIES = ['action', 'waiting', 'fyi', 'suspicious'] as const;
export type Category = (typeof CATEGORIES)[number];

export const EXTRACT_KINDS = ['invoice', 'meeting', 'request', 'reply_to'] as const;
export type ExtractKind = (typeof EXTRACT_KINDS)[number];

export const ACTIONS = ['draft_reply', 'send_email', 'forward', 'create_event', 'add_task', 'label', 'archive', 'prepare_payment'] as const;
export type ActionKind = (typeof ACTIONS)[number];

export const COMPARATORS = ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'contains'] as const;
export type Comparator = (typeof COMPARATORS)[number];

export type Expr =
  | { lit: string | number | boolean }
  | { ref: string; field?: string }
  | { handle: string; field?: string };

export type Step =
  | { op: 'select'; out: string; unreadOnly?: boolean; category?: Category }
  | { op: 'classify'; out: string; input: string }
  | { op: 'extract'; out: string; input: string; kind: ExtractKind }
  | { op: 'summarize'; out: string; input: string; maxChars: number }
  | { op: 'filter'; out: string; input: string; field: string; cmp: Comparator; value: string | number }
  | { op: 'for_each'; input: string; as: string; body: Step[] }
  | { op: 'compose'; out: string; template: string; slots: Record<string, Expr> }
  | { op: 'ask_user'; out: string; question: string }
  | { op: 'act'; action: ActionKind; args: Record<string, Expr> };

export interface Plan {
  version: 1;
  intent: string;
  steps: Step[];
}

/** Arguments each action accepts, and which of them carry content that leaves the device. */
export const ACTION_ARGS: Record<ActionKind, { required: string[]; optional: string[]; recipients: string[]; content: string[] }> = {
  draft_reply: { required: ['message', 'body'], optional: ['subject'], recipients: [], content: ['body', 'subject'] },
  send_email: { required: ['to', 'subject', 'body'], optional: ['inReplyTo'], recipients: ['to'], content: ['subject', 'body', 'inReplyTo'] },
  forward: { required: ['message', 'to'], optional: ['note'], recipients: ['to'], content: ['message', 'note'] },
  create_event: { required: ['title', 'start'], optional: ['end', 'attendees', 'location'], recipients: ['attendees'], content: ['title', 'location'] },
  add_task: { required: ['title'], optional: ['due', 'message'], recipients: [], content: [] },
  label: { required: ['message', 'label'], optional: [], recipients: [], content: [] },
  archive: { required: ['message'], optional: [], recipients: [], content: [] },
  prepare_payment: { required: ['payee', 'amount', 'account'], optional: ['due', 'invoice', 'message'], recipients: [], content: ['payee', 'amount', 'account'] },
};

export const MAX_STEPS = 24;
const VAR_NAME = /^[a-z][a-z0-9_]{0,31}$/;

export interface PlanIssue {
  path: string;
  message: string;
}

/**
 * Structural validation. Rejects unknown operations, unknown actions,
 * undefined variables, nested loops and oversized plans. A plan that fails
 * validation never runs.
 */
export function validatePlan(plan: unknown): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const p = plan as Partial<Plan>;
  if (!p || typeof p !== 'object') return [{ path: '', message: 'plan must be an object' }];
  if (p.version !== 1) issues.push({ path: 'version', message: 'version must be 1' });
  if (typeof p.intent !== 'string' || p.intent.length > 200) issues.push({ path: 'intent', message: 'intent must be a string of at most 200 characters' });
  if (!Array.isArray(p.steps)) return [...issues, { path: 'steps', message: 'steps must be an array' }];

  let count = 0;
  const checkExpr = (e: Expr, path: string, scope: Set<string>) => {
    if (!e || typeof e !== 'object') return issues.push({ path, message: 'expression must be an object' });
    const keys = Object.keys(e);
    if ('lit' in e) {
      if (!['string', 'number', 'boolean'].includes(typeof e.lit)) issues.push({ path, message: 'literal must be a string, number or boolean' });
      if (keys.length !== 1) issues.push({ path, message: 'literal takes no other keys' });
    } else if ('ref' in e) {
      if (!scope.has(e.ref)) issues.push({ path, message: `unknown variable "${e.ref}"` });
    } else if ('handle' in e) {
      if (typeof e.handle !== 'string' || !/^\$[a-z0-9_]+$/.test(e.handle)) issues.push({ path, message: 'handles look like $req1' });
    } else {
      issues.push({ path, message: 'expression must be lit, ref or handle' });
    }
    return undefined;
  };

  const walk = (steps: Step[], scope: Set<string>, base: string, depth: number) => {
    steps.forEach((s, i) => {
      const path = `${base}[${i}]`;
      count++;
      const declare = (name: string) => {
        if (!VAR_NAME.test(name)) issues.push({ path: `${path}.out`, message: `invalid variable name "${name}"` });
        scope.add(name);
      };
      const need = (name: string) => {
        if (!scope.has(name)) issues.push({ path, message: `unknown variable "${name}"` });
      };
      switch (s.op) {
        case 'select':
          if (s.category !== undefined && !CATEGORIES.includes(s.category)) issues.push({ path, message: 'unknown category' });
          declare(s.out);
          break;
        case 'classify':
          need(s.input);
          declare(s.out);
          break;
        case 'extract':
          need(s.input);
          if (!EXTRACT_KINDS.includes(s.kind)) issues.push({ path, message: `unknown extract kind "${String(s.kind)}"` });
          declare(s.out);
          break;
        case 'summarize':
          need(s.input);
          if (!Number.isInteger(s.maxChars) || s.maxChars < 20 || s.maxChars > 600) issues.push({ path, message: 'maxChars must be 20 to 600' });
          declare(s.out);
          break;
        case 'filter':
          need(s.input);
          if (!COMPARATORS.includes(s.cmp)) issues.push({ path, message: 'unknown comparator' });
          declare(s.out);
          break;
        case 'for_each': {
          need(s.input);
          if (depth > 0) issues.push({ path, message: 'loops may not nest' });
          if (!Array.isArray(s.body) || s.body.length === 0) issues.push({ path, message: 'loop body must not be empty' });
          const inner = new Set(scope);
          if (!VAR_NAME.test(s.as)) issues.push({ path, message: `invalid loop variable "${s.as}"` });
          inner.add(s.as);
          walk(s.body ?? [], inner, `${path}.body`, depth + 1);
          break;
        }
        case 'compose':
          if (typeof s.template !== 'string' || s.template.length > 2000) issues.push({ path, message: 'template must be a string of at most 2000 characters' });
          for (const [k, e] of Object.entries(s.slots ?? {})) {
            checkExpr(e, `${path}.slots.${k}`, scope);
            if (!s.template.includes(`{${k}}`)) issues.push({ path, message: `slot "${k}" is not used in the template` });
          }
          declare(s.out);
          break;
        case 'ask_user':
          if (typeof s.question !== 'string' || !s.question.trim()) issues.push({ path, message: 'question must not be empty' });
          declare(s.out);
          break;
        case 'act': {
          const spec = ACTION_ARGS[s.action];
          if (!spec) {
            issues.push({ path, message: `unknown action "${String(s.action)}"` });
            break;
          }
          for (const r of spec.required) if (!(r in (s.args ?? {}))) issues.push({ path, message: `${s.action} requires "${r}"` });
          for (const [k, e] of Object.entries(s.args ?? {})) {
            if (![...spec.required, ...spec.optional].includes(k)) issues.push({ path, message: `${s.action} does not take "${k}"` });
            checkExpr(e, `${path}.args.${k}`, scope);
          }
          break;
        }
        default:
          issues.push({ path, message: `unknown op "${String((s as { op?: unknown }).op)}"` });
      }
    });
  };

  walk(p.steps, new Set(), 'steps', 0);
  if (count > MAX_STEPS) issues.push({ path: 'steps', message: `plans are limited to ${MAX_STEPS} steps` });
  return issues;
}
