import { canonicalJson, sha256Hex } from '../hash';
import type { RejectTainted } from '../taint';
import { ACTIONS } from '../plan/ir';

/**
 * The egress firewall: the only module allowed to build a request for the
 * cloud Planner.
 *
 * Compile time: the request text is typed `S & RejectTainted<S>`, so a
 * Tainted<string> (anything read from email) is a type error.
 * Run time: the request must match an allowlisted schema, and any value that
 * carries an email provenance label is rejected.
 *
 * Scope: this governs the app's own AI requests. It makes no claim about
 * requests the browser or operating system make.
 */
export const PLAN_GRAMMAR_VERSION = 'glovebox-plan-ir/1';

export interface HandleDescriptor {
  /** Like $req1. */
  handle: string;
  /** What kind of request was approved, e.g. send_file. Never its content. */
  kind: string;
  /** Field names available on the handle. */
  fields: string[];
}

export interface PlannerRequest {
  purpose: 'plan';
  grammar: string;
  userRequest: string;
  actions: readonly string[];
  handles: HandleDescriptor[];
}

export class EgressViolation extends Error {
  constructor(readonly detail: string) {
    super(`Egress blocked: ${detail}`);
  }
}

const HANDLE = /^\$[a-z0-9_]+$/;
const FIELD = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
const KIND = /^[a-z_]{1,24}$/;

/** Looks for runtime objects that came out of the mailbox or the interpreter. */
function carriesEmailProvenance(x: unknown, depth = 0): boolean {
  if (depth > 6 || x === null || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  if ('label' in o && typeof o.label === 'object' && o.label !== null && Array.isArray((o.label as { sources?: unknown }).sources)) {
    return ((o.label as { sources: unknown[] }).sources.length ?? 0) > 0;
  }
  if ('html' in o && 'headers' in o) return true; // an Email object
  return Object.values(o).some((v) => carriesEmailProvenance(v, depth + 1));
}

export function buildPlannerRequest<S extends string>(input: { userRequest: S & RejectTainted<S>; handles?: HandleDescriptor[] }): PlannerRequest {
  if (carriesEmailProvenance(input)) throw new EgressViolation('input carries email provenance');
  if (typeof input.userRequest !== 'string') throw new EgressViolation('userRequest must be a string');
  const userRequest = input.userRequest.trim();
  if (!userRequest) throw new EgressViolation('empty request');
  if (userRequest.length > 2000) throw new EgressViolation('request longer than 2000 characters');

  const handles = (input.handles ?? []).map((h) => {
    const keys = Object.keys(h);
    if (keys.some((k) => !['handle', 'kind', 'fields'].includes(k))) throw new EgressViolation(`handle descriptor has unexpected key`);
    if (!HANDLE.test(h.handle)) throw new EgressViolation(`bad handle name "${h.handle}"`);
    if (!KIND.test(h.kind)) throw new EgressViolation(`bad handle kind "${h.kind}"`);
    if (!Array.isArray(h.fields) || !h.fields.every((f) => typeof f === 'string' && FIELD.test(f))) throw new EgressViolation('handle fields must be names only');
    return { handle: h.handle, kind: h.kind, fields: [...h.fields] };
  });

  return { purpose: 'plan', grammar: PLAN_GRAMMAR_VERSION, userRequest, actions: ACTIONS, handles };
}

/** Re-checks a finished request right before it leaves, so nothing can be added after building. */
export function assertEgressAllowed(request: PlannerRequest): void {
  const keys = Object.keys(request).sort().join(',');
  if (keys !== 'actions,grammar,handles,purpose,userRequest') throw new EgressViolation(`unexpected request shape (${keys})`);
  if (request.purpose !== 'plan' || request.grammar !== PLAN_GRAMMAR_VERSION) throw new EgressViolation('unexpected purpose or grammar');
  if (carriesEmailProvenance(request)) throw new EgressViolation('request carries email provenance');
}

export async function requestDigest(request: PlannerRequest): Promise<{ body: string; sha256: string; bytes: number }> {
  const body = canonicalJson(request);
  return { body, sha256: await sha256Hex(body), bytes: new TextEncoder().encode(body).length };
}
