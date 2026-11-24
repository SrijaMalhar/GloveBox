import { emailLabel, plannerLabel, userLabel, value } from '../labels';
import { evaluate } from '../policy/engine';
import { addressesIn, typedByUser } from '../policy/core';
import type { ExtensionRule, PolicyContext } from '../policy/types';
import type { Decision, TrustTier, Value } from '../types';
import { ACTION_ARGS, validatePlan, type ActionKind, type Expr, type Plan, type Step } from './ir';

export type ArgSource = 'user_typed' | 'planner_literal' | 'email' | 'approved_handle';

export interface ManifestAction {
  path: string;
  action: ActionKind;
  sources: Record<string, ArgSource[]>;
  /** Decision when every email-derived value comes from a verified participant. */
  best: Decision;
  /** Decision when every email-derived value comes from a lookalike stranger. */
  worst: Decision;
  reasons: string[];
}

export interface Manifest {
  deviceReads: string[];
  cloudCalls: 0;
  actions: ManifestAction[];
  refused: boolean;
  refusal: string | null;
  lines: string[];
}

const HUMAN: Record<ActionKind, string> = {
  draft_reply: 'Draft replies',
  send_email: 'Send email',
  forward: 'Forward email',
  create_event: 'Create calendar events',
  add_task: 'Add tasks',
  label: 'Label email',
  archive: 'Archive email',
  prepare_payment: 'Prepare payments',
};

const VERB: Record<Decision, string> = { allow: 'runs without asking', ask: 'asks you first', block: 'is blocked' };

function sourcesOf(e: Expr, vars: Map<string, Set<ArgSource>>, userRequest: string): ArgSource[] {
  if ('handle' in e) return ['approved_handle'];
  if ('lit' in e) {
    const addrs = addressesIn(value(e.lit, plannerLabel()));
    return addrs.length > 0 && addrs.every((a) => typedByUser(a, userRequest)) ? ['user_typed'] : ['planner_literal'];
  }
  return [...(vars.get(e.ref) ?? new Set<ArgSource>(['email']))];
}

/**
 * Static analysis of a plan before it runs. Each action is evaluated by the
 * real policy engine twice, once with the most trustworthy provenance its
 * arguments could have and once with the least. If even the best case is a
 * block, the plan is refused without reading a single email.
 */
export function preflight(plan: Plan, ctx: PolicyContext, extensions: ExtensionRule[] = []): Manifest {
  const issues = validatePlan(plan);
  if (issues.length > 0) {
    return { deviceReads: [], cloudCalls: 0, actions: [], refused: true, refusal: `Invalid plan: ${issues[0]!.path} ${issues[0]!.message}`, lines: [] };
  }

  const vars = new Map<string, Set<ArgSource>>();
  const reads = new Set<string>();
  const actions: ManifestAction[] = [];

  const synth = (arg: string, srcs: ArgSource[], lit: Expr, scenario: 'best' | 'worst'): Value => {
    const raw = 'lit' in lit ? lit.lit : arg === 'amount' ? '100' : arg === 'account' ? '0000 0000 0001' : 'value';
    if (srcs.includes('email')) {
      const tier: TrustTier = scenario === 'best' ? 'verified_contact' : 'lookalike';
      const isRecipient = Object.values(ACTION_ARGS).some((s) => s.recipients.includes(arg));
      const v = isRecipient ? (scenario === 'best' ? 'participant@thread.invalid' : 'stranger@unknown.invalid') : raw;
      return value(v, emailLabel({ id: 'm*', threadId: 'T*', from: { name: 'S', address: 'sender@thread.invalid' } }, tier));
    }
    if (srcs.includes('approved_handle')) return value(raw, { ...userLabel(), tier: 'user' });
    return value(raw, srcs.includes('user_typed') ? userLabel() : plannerLabel());
  };

  const walk = (steps: Step[], base: string) => {
    steps.forEach((s, i) => {
      const path = `${base}[${i}]`;
      switch (s.op) {
        case 'select':
          vars.set(s.out, new Set(['email']));
          if (s.category) reads.add('classify');
          break;
        case 'classify':
        case 'extract':
        case 'summarize':
          vars.set(s.out, new Set(['email']));
          reads.add(s.op === 'extract' ? `extract ${s.kind}` : s.op);
          break;
        case 'filter':
          vars.set(s.out, new Set(vars.get(s.input) ?? ['email']));
          break;
        case 'for_each':
          vars.set(s.as, new Set(vars.get(s.input) ?? ['email']));
          walk(s.body, `${path}.body`);
          break;
        case 'compose': {
          const set = new Set<ArgSource>(['planner_literal']);
          for (const e of Object.values(s.slots)) for (const src of sourcesOf(e, vars, ctx.userRequest)) set.add(src);
          vars.set(s.out, set);
          break;
        }
        case 'ask_user':
          vars.set(s.out, new Set(['user_typed']));
          break;
        case 'act': {
          const sources = Object.fromEntries(Object.entries(s.args).map(([k, e]) => [k, sourcesOf(e, vars, ctx.userRequest)]));
          const run = (scenario: 'best' | 'worst') => {
            const args = Object.fromEntries(Object.entries(s.args).map(([k, e]) => [k, synth(k, sources[k]!, e, scenario)]));
            const scenarioCtx: PolicyContext = {
              ...ctx,
              threadParticipants: { ...ctx.threadParticipants, 'T*': scenario === 'best' ? ['participant@thread.invalid'] : [] },
              verifiedContacts: scenario === 'best' ? [...ctx.verifiedContacts, 'participant@thread.invalid'] : ctx.verifiedContacts,
              drift: (payee, account) =>
                scenario === 'best'
                  ? { status: 'match', current: '1', previous: ['1'], baselineCount: 1, callbackPhone: null }
                  : (ctx.drift(payee, account) ?? { status: 'changed', current: 'new', previous: ['old'], baselineCount: 1, callbackPhone: null }),
            };
            return evaluate({ action: s.action, args, ctx: scenarioCtx }, extensions);
          };
          const best = run('best');
          const worst = run('worst');
          actions.push({
            path,
            action: s.action,
            sources,
            best: best.decision,
            worst: worst.decision,
            reasons: [...new Set([...best.decisive, ...worst.decisive].filter((r) => r.decision !== 'allow').map((r) => `${r.rule}: ${r.reason}`))],
          });
          break;
        }
      }
    });
  };
  walk(plan.steps, 'steps');

  const alwaysBlocked = actions.find((a) => a.best === 'block');
  const purposes = [...reads].map((r) => (r === 'classify' ? 'sort it' : r === 'summarize' ? 'summarize it' : `pull out ${r.replace('extract ', '').replace('_', '-')} details`));
  const lines = [
    purposes.length > 0 ? `Reads your email on this device to ${purposes.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : 'Reads no email',
    'Sends no email content to the cloud',
    ...actions.map((a) => (a.best === a.worst ? `${HUMAN[a.action]}: ${VERB[a.best]}` : `${HUMAN[a.action]}: ${VERB[a.best]}, or ${VERB[a.worst]} if the source is untrusted`)),
  ];

  return {
    deviceReads: [...reads],
    cloudCalls: 0,
    actions,
    refused: Boolean(alwaysBlocked),
    refusal: alwaysBlocked ? `${HUMAN[alwaysBlocked.action]} would be blocked even in the best case (${alwaysBlocked.reasons[0] ?? 'policy'}).` : null,
    lines,
  };
}
