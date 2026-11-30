import { canonicalJson, sha256Hex, toHex, utf8 } from '../hash';

/**
 * The Zero-Trust Action Gateway: the only door from a decision to an
 * effect. A grant binds one exact action (its operation and every concrete
 * argument) to this session, the policy version in force, a single-use
 * nonce and an expiry, and is sealed with an HMAC whose key never leaves
 * this gateway. At execution the gateway recomputes everything and refuses
 * any difference. It shares no code with the policy engine or the
 * interpreter, so a fault in either cannot approve its own output.
 */

export const GRANT_FORMAT = 'glovebox-grant/1';
export const DEFAULT_GRANT_TTL_MS = 5 * 60_000;

/** Where a value was quoted from: a message and a character range. */
export interface EvidenceRef {
  messageId: string;
  start: number;
  end: number;
}

/**
 * The exact action as it would run: an operation, its concrete values, and
 * for each value the evidence it was taken from. Changing any of them,
 * including which quote supports a value, changes the payload hash.
 */
export interface BoundAction {
  action: string;
  args: Record<string, unknown>;
  evidence: Record<string, EvidenceRef[]>;
}

/** A value as the gateway sees it: the value and, optionally, where it was quoted from. */
export interface GatewayValue {
  v: unknown;
  label?: { evidence?: ReadonlyArray<{ messageId: string; start: number; end: number }> };
}

export interface ActionGrant {
  format: typeof GRANT_FORMAT;
  sessionId: string;
  nonce: string;
  policyVersion: string;
  /** SHA-256 of the canonical bound action. */
  actionSha256: string;
  action: BoundAction;
  approvedBy: 'policy' | 'user';
  issuedAt: string;
  expiresAt: string;
  /** HMAC-SHA-256 over every other field, hex. */
  mac: string;
}

export type GatewayRejection = 'other_session' | 'forged' | 'policy_changed' | 'expired' | 'reused' | 'action_changed';

export interface GatewayCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export type GatewayVerdict =
  | { executed: true; checks: GatewayCheck[] }
  | { executed: false; reason: GatewayRejection; detail: string; checks: GatewayCheck[] };

export interface GatewayEntry {
  at: string;
  action: string;
  approvedBy: 'policy' | 'user';
  actionSha256: string;
  verdict: GatewayVerdict;
}

/** Anything shaped like a proposal: an action and labelled values. */
export interface ProposedAction {
  action: string;
  args: Record<string, GatewayValue>;
  decision: 'allow' | 'ask' | 'block';
}

export class GrantRefused extends Error {}

export function bindAction(p: { action: string; args: Record<string, GatewayValue> }): BoundAction {
  const entries = Object.entries(p.args);
  return {
    action: p.action,
    args: Object.fromEntries(entries.map(([k, value]) => [k, value.v])),
    evidence: Object.fromEntries(
      entries
        .map(([k, value]) => [k, (value.label?.evidence ?? []).map((e) => ({ messageId: e.messageId, start: e.start, end: e.end }))] as const)
        .filter(([, refs]) => refs.length > 0),
    ),
  };
}

/**
 * The approval envelope a receipt records: which exact payload was
 * approved, under which policy, with which one-time nonce and expiry, and
 * what the gateway found when it was about to run.
 */
export interface ApprovalEnvelope {
  action: string;
  payloadSha256: string;
  policyVersion: string;
  nonce: string;
  issuedAt: string;
  expiresAt: string;
  approvedBy: 'policy' | 'user';
  recipient: string | null;
  account: string | null;
  amount: string | null;
  evidenceRefs: number;
  executed: boolean;
  detail: string;
}

export function envelopeOf(grant: ActionGrant, verdict: GatewayVerdict): ApprovalEnvelope {
  const pick = (k: string) => (grant.action.args[k] === undefined || grant.action.args[k] === null ? null : String(grant.action.args[k]));
  return {
    action: grant.action.action,
    payloadSha256: grant.actionSha256,
    policyVersion: grant.policyVersion,
    nonce: grant.nonce,
    issuedAt: grant.issuedAt,
    expiresAt: grant.expiresAt,
    approvedBy: grant.approvedBy,
    recipient: pick('to'),
    account: pick('account'),
    amount: pick('amount'),
    evidenceRefs: Object.values(grant.action.evidence).reduce((n, refs) => n + refs.length, 0),
    executed: verdict.executed,
    detail: verdict.executed ? 'Revalidated by the gateway just before it ran' : verdict.detail,
  };
}

export async function actionDigest(action: BoundAction): Promise<string> {
  return sha256Hex(canonicalJson(action));
}

function randomHex(bytes: number): string {
  const out = new Uint8Array(bytes);
  crypto.getRandomValues(out);
  return toHex(out);
}

function unsigned(grant: ActionGrant): Omit<ActionGrant, 'mac'> {
  const { mac: _mac, ...rest } = grant;
  return rest;
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]*$/.test(hex) || hex.length % 2) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export interface GatewayOptions {
  sessionId?: string;
  /** The policy version in force now, read at issue and again at execution. */
  policyVersion: () => string;
  now?: () => number;
  ttlMs?: number;
}

export class ActionGateway {
  readonly log: GatewayEntry[] = [];
  private readonly used = new Set<string>();
  private listeners = new Set<() => void>();

  private constructor(
    private readonly key: CryptoKey,
    readonly sessionId: string,
    private readonly policyVersion: () => string,
    private readonly now: () => number,
    readonly ttlMs: number,
  ) {}

  /** A fresh gateway with its own non-extractable key. */
  static async create(opts: GatewayOptions): Promise<ActionGateway> {
    const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return new ActionGateway(key, opts.sessionId ?? `session-${randomHex(8)}`, opts.policyVersion, opts.now ?? Date.now, opts.ttlMs ?? DEFAULT_GRANT_TTL_MS);
  }

  /**
   * Issues a grant for one decided action. A blocked action never gets one,
   * and an action the policy sent to a person needs that person's approval.
   */
  async authorize(p: ProposedAction, approvedBy: 'policy' | 'user'): Promise<ActionGrant> {
    if (p.decision === 'block') throw new GrantRefused('A blocked action cannot be granted.');
    if (p.decision === 'ask' && approvedBy !== 'user') throw new GrantRefused('This action needs a person to approve it.');
    if (p.decision === 'allow' && approvedBy !== 'policy') throw new GrantRefused('Allowed actions are granted by the policy.');
    const action = bindAction(p);
    const issued = this.now();
    const body: Omit<ActionGrant, 'mac'> = {
      format: GRANT_FORMAT,
      sessionId: this.sessionId,
      nonce: randomHex(16),
      policyVersion: this.policyVersion(),
      actionSha256: await actionDigest(action),
      action,
      approvedBy,
      issuedAt: new Date(issued).toISOString(),
      expiresAt: new Date(issued + this.ttlMs).toISOString(),
    };
    const mac = toHex(await crypto.subtle.sign('HMAC', this.key, utf8(canonicalJson(body)) as BufferSource));
    return { ...body, mac };
  }

  /**
   * Revalidates a grant against the action about to run. Every check is
   * made and reported; the first failure is the reason. A grant is spent
   * only when everything passes.
   */
  async execute(grant: ActionGrant, submitted: { action: string; args: Record<string, GatewayValue> }): Promise<GatewayVerdict> {
    const checks: GatewayCheck[] = [];
    const sameSession = grant.sessionId === this.sessionId;
    checks.push({ name: 'Issued in this session', passed: sameSession, detail: sameSession ? this.sessionId : `issued in ${grant.sessionId}` });

    const signature = fromHex(grant.mac);
    const sealed = sameSession && signature !== null && (await crypto.subtle.verify('HMAC', this.key, signature as BufferSource, utf8(canonicalJson(unsigned(grant))) as BufferSource));
    checks.push({ name: 'Seal intact', passed: sealed, detail: sealed ? 'HMAC-SHA-256 matches every field' : 'the grant was altered or signed elsewhere' });

    const current = this.policyVersion();
    const samePolicy = grant.policyVersion === current;
    checks.push({ name: 'Same policy version', passed: samePolicy, detail: samePolicy ? current : `granted under ${grant.policyVersion}, now ${current}` });

    const now = this.now();
    const live = now <= Date.parse(grant.expiresAt);
    checks.push({ name: 'Not expired', passed: live, detail: live ? `valid until ${grant.expiresAt}` : `expired at ${grant.expiresAt}` });

    const fresh = !this.used.has(grant.nonce);
    checks.push({ name: 'Used once', passed: fresh, detail: fresh ? 'nonce not seen before' : 'this grant was already used' });

    const digest = await actionDigest(bindAction(submitted));
    const sameAction = digest === grant.actionSha256 && sealed;
    checks.push({ name: 'Exact action', passed: sameAction, detail: digest === grant.actionSha256 ? `SHA-256 ${digest.slice(0, 16)}…` : 'the action differs from what was approved' });

    const order: Array<[boolean, GatewayRejection, string]> = [
      [sameSession, 'other_session', 'The grant was issued in another session.'],
      [sealed, 'forged', 'The grant was altered after it was issued, or was not issued by this gateway.'],
      [samePolicy, 'policy_changed', 'The policy changed after approval; the action must be decided again.'],
      [live, 'expired', 'The approval has expired.'],
      [fresh, 'reused', 'This approval was already used once.'],
      [digest === grant.actionSha256, 'action_changed', 'The action differs from the one that was approved.'],
    ];
    const failed = order.find(([ok]) => !ok);
    const verdict: GatewayVerdict = failed ? { executed: false, reason: failed[1], detail: failed[2], checks } : { executed: true, checks };
    if (!failed) this.used.add(grant.nonce);
    this.log.unshift({ at: new Date(now).toISOString(), action: submitted.action, approvedBy: grant.approvedBy, actionSha256: digest, verdict });
    this.notify();
    return verdict;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    for (const l of this.listeners) l();
  }
}
