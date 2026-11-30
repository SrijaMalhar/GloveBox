import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import { gradeNaive, runNaiveTwinLive, runNaiveTwinScripted, type NaiveResult } from '../ai/naiveTwin';
import { isTransientPlannerError, planInCloud, type PlannerResult } from '../ai/planner';
import { createLiveReader, type LiveReader, type ReaderCall } from '../ai/reader';
import { fixtureReader, replayPlan } from '../ai/replay';
import { layeredReader, ruleReader } from '../ai/ruleReader';
import { deviceModelStatus, type DeviceModelStatus } from '../ai/deviceModel';
import { readConfig, runMode, type AppConfig, type RunMode } from '../config/env';
import { TRUSTED_POLICY_KEYS } from '../config/policyKeys';
import { EgressAudit } from '../core/egress/audit';
import { requestDigest } from '../core/egress/firewall';
import { preparePlannerRequest } from '../core/egress/plannerCall';
import { inspectPlannerPayload } from '../core/egress/inspect';
import { readerModeFor } from '../core/inference/verify';
import type { DecisionEntry, ExecutionRecord } from '../core/receipt/receipt';
import { runPlan } from '../core/interpreter/interpreter';
import type { RunResult } from '../core/interpreter/runtime';
import type { Plan } from '../core/plan/ir';
import { browserStorage, PolicyStore } from '../core/policy/store';
import type { ReaderPort } from '../core/reader/port';
import { containsCanary, createCanary } from '../core/reader/tripwire';
import { browserParse } from '../core/scanner/hidden';
import type { Value } from '../core/types';
import type { Email } from '../core/email';
import { INBOX } from '../data/inbox';
import { CONTACTS, PAYMENT_HISTORY } from '../data/people';
import shippedBundle from '../data/policyBundle.signed.json';
import { READER_FIXTURES } from '../data/readerFixtures';
import { initFirebase, verifyAppCheck, type FirebaseHandles } from '../firebase/app';
import { recordArenaAttempt, syncAuditEntry, watchArenaStats, type ArenaStats } from '../firebase/firestore';
import { loadRemoteSettings, watchRemoteSettings, type RemoteSettings } from '../firebase/remoteConfig';
import { ApprovalQueue, type ApprovalItem } from './approvals';
import { ActionGateway, envelopeOf, GrantRefused, type ApprovalEnvelope } from '../core/gateway/gateway';
import { FirewallLog, measureCrossing } from './firewallLog';
import { buildRecord, emailSources, RunRecorder } from './execution';
import { NetworkTripwire } from './networkTripwire';
import { EventLog } from './securityEvents';
import { buildWorld, type World } from './world';

export interface ApprovedHandle {
  kind: string;
  fields: Record<string, Value>;
  fromEmail: string;
}

export type ReaderKind = 'nano' | 'nano_or_cloud' | 'fixtures' | 'rules';

/**
 * One running instance of Glovebox: configuration, Firebase, the policy
 * store, the egress audit and the device world. UI components read from it
 * and call its methods; they never talk to models directly.
 */
export class Session {
  readonly audit = new EgressAudit();
  /** Every Planner request as it reached the egress firewall, with proof that no email was in it. */
  readonly firewall = new FirewallLog();
  /** The security event timeline for every run in this session. */
  readonly events = new EventLog();
  /** Actions waiting for the user, and the ones the policy blocked. */
  readonly approvals = new ApprovalQueue();
  /** The only door from a decision to an effect; set up in create(). */
  gateway: ActionGateway | null = null;
  private readonly envelopes = new Map<string, Promise<ApprovalEnvelope | null>>();
  readonly canary = createCanary();
  /** Watches what the page sends while the private Reader runs. */
  readonly tripwire = new NetworkTripwire();
  /** The last Reader and Planner calls whose location the SDK reported and the checks accepted. */
  lastVerified: { reader: { at: string; observed: string; model: string } | null; planner: { at: string; observed: string; model: string } | null } = { reader: null, planner: null };
  private currentRec: RunRecorder | null = null;
  /** App Check as tested by requesting a token, not as configured. */
  appCheck: { state: 'unverified' | 'verified' | 'failed' | 'not configured'; at?: string; error?: string } = { state: 'unverified' };
  /** Text the Reader has produced in this session, so the payload inspector can prove none of it is sent. */
  private readerOutputs: string[] = [];
  readonly world: World;
  readonly handles: Record<string, ApprovedHandle> = {};
  deviceStatus: DeviceModelStatus = 'unsupported';
  cloudReaderConsent = false;
  settings: RemoteSettings;
  private liveReader: LiveReader | null = null;
  private listeners = new Set<() => void>();
  /** The on-device Reader call in progress, if any, in plain words. Shown while a run reads. */
  readerActivity: { label: string; startedAt: number } | null = null;

  private constructor(
    readonly config: AppConfig,
    readonly mode: RunMode,
    readonly firebase: FirebaseHandles | null,
    readonly ai: AI | null,
    readonly policy: PolicyStore,
  ) {
    this.settings = { policyBundle: null, plannerModel: config.plannerModel, readerCloudModel: config.readerCloudModel, readerFallback: 'consent' };
    this.world = buildWorld(INBOX, browserParse, () => this.policy.current.rules);
    this.audit.subscribe(() => this.notify());
    this.firewall.subscribe(() => this.notify());
    this.events.subscribe(() => this.notify());
    this.approvals.subscribe(() => this.notify());
  }

  /**
   * A session for this page. `replay: true` builds a second, deterministic
   * session (recorded Reader outputs and built-in plans, no Firebase, no
   * network tripwire of its own) for side-by-side comparisons.
   */
  static async create(opts: { replay?: boolean } = {}): Promise<Session> {
    const config = readConfig();
    const firebase = opts.replay ? null : initFirebase(config);
    const ai = firebase ? getAI(firebase.app, { backend: new GoogleAIBackend() }) : null;
    const policy = new PolicyStore(TRUSTED_POLICY_KEYS, browserStorage());
    await policy.restore();
    await policy.offer(shippedBundle);
    const session = new Session(config, opts.replay ? 'replay' : runMode(config), firebase, ai, policy);
    session.gateway = await ActionGateway.create({ policyVersion: () => session.policyVersionLabel() });
    session.gateway.subscribe(() => session.notify());
    session.approvals.onCommit = (item) => void session.envelopes.set(`${item.request}\u0000${item.id}`, session.executeThroughGateway(item));
    if (typeof window !== 'undefined' && !opts.replay) session.tripwire.install(window as never);
    session.deviceStatus = await deviceModelStatus();
    if (firebase) await session.connectRemote(firebase);
    if (!firebase) session.appCheck = { state: 'not configured' };
    else void session.checkAppCheck();
    return session;
  }

  private async connectRemote(firebase: FirebaseHandles) {
    const defaults = this.settings;
    this.settings = await loadRemoteSettings(firebase.app, defaults);
    await this.offerBundle(this.settings.policyBundle);
    watchRemoteSettings(firebase.app, defaults, async (s) => {
      this.settings = s;
      await this.offerBundle(s.policyBundle);
      this.notify();
    });
    this.audit.subscribe((entries) => {
      const last = entries.at(-1);
      if (last) void syncAuditEntry(firebase.app, last).catch(() => undefined);
    });
  }

  private async offerBundle(raw: string | null) {
    if (!raw) return;
    try {
      await this.policy.offer(JSON.parse(raw));
    } catch {
      await this.policy.offer(raw);
    }
  }

  private exclusiveTail: Promise<void> = Promise.resolve();
  private exclusivePending = 0;

  /**
   * Runs one model-calling task at a time. While the on-device Reader reads,
   * the network tripwire blocks every cloud model request, so a Planner or
   * baseline call started by another panel at the same moment would be
   * refused. Tasks started through here wait for the one in progress instead.
   * onWait is called when the task has to wait.
   */
  async exclusive<T>(task: () => Promise<T>, onWait?: () => void): Promise<T> {
    const previous = this.exclusiveTail;
    let release!: () => void;
    this.exclusiveTail = new Promise<void>((resolve) => (release = resolve));
    if (this.exclusivePending++ > 0) onWait?.();
    try {
      await previous;
      return await task();
    } finally {
      this.exclusivePending -= 1;
      release();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const l of this.listeners) l();
  }

  get readerKind(): ReaderKind {
    if (this.mode === 'replay') return 'fixtures';
    if (this.deviceStatus === 'available') return this.cloudReaderConsent && this.settings.readerFallback === 'consent' ? 'nano_or_cloud' : 'nano';
    return this.cloudReaderConsent && this.settings.readerFallback === 'consent' ? 'nano_or_cloud' : 'rules';
  }

  setCloudReaderConsent(value: boolean) {
    this.cloudReaderConsent = value;
    this.liveReader = null;
    this.notify();
  }

  /** The Reader for this session, chosen by mode, device and consent. */
  reader(): ReaderPort {
    const kind = this.readerKind;
    if (kind === 'fixtures') return layeredReader(fixtureReader(), (id) => id in READER_FIXTURES, ruleReader());
    if (kind === 'rules' || !this.ai) return ruleReader();
    return this.live(this.ai, kind === 'nano_or_cloud');
  }

  /** Recorded fixtures, then rules: the same answers every time, for benchmarks anyone can reproduce. */
  deterministicReader(): ReaderPort {
    return layeredReader(fixtureReader(), (id) => id in READER_FIXTURES, ruleReader());
  }

  private live(ai: AI, allowCloudFallback: boolean): LiveReader {
    if (!this.liveReader) {
      this.liveReader = createLiveReader({
        ai,
        allowCloudFallback,
        cloudModel: this.settings.readerCloudModel,
        canary: this.canary,
        consensus: true,
        audit: this.audit,
        localAvailability: () => this.deviceStatus,
        modeReason: readerModeFor(this.deviceStatus, allowCloudFallback).reason,
        onStart: ({ label }) => {
          this.readerActivity = { label, startedAt: Date.now() };
          this.notify();
        },
        onInference: (c: ReaderCall) => {
          this.readerActivity = null;
          this.notify();
          this.currentRec?.readerCall(c);
          if (c.succeeded && c.check?.verified) this.lastVerified.reader = { at: new Date().toISOString(), observed: c.observed, model: c.model };
        },
      });
    }
    return this.liveReader;
  }

  /** Must be called from a click: Chrome only downloads the model after user activation. */
  async prepareDevice(onProgress: (fraction: number) => void): Promise<void> {
    // Built directly: while Nano is only "downloadable", reader() still returns the rule reader.
    if (!this.ai) throw new Error('Gemini Nano runs through Firebase AI Logic, so it needs live mode.');
    await this.live(this.ai, this.readerKind === 'nano_or_cloud').initialize(onProgress);
    this.deviceStatus = await deviceModelStatus();
    this.notify();
  }

  handleDescriptors(): Record<string, { kind: string; fields: string[] }> {
    return Object.fromEntries(Object.entries(this.handles).map(([h, v]) => [h, { kind: v.kind, fields: Object.keys(v.fields) }]));
  }

  /** The exact bytes the Planner would receive, for display and for Proof Mode. */
  async plannerPreview(userRequest: string) {
    return requestDigest(preparePlannerRequest({ userRequest, inbox: this.world.inbox, approvedHandles: this.handleDescriptors() }));
  }

  async checkAppCheck(): Promise<void> {
    this.appCheck = await verifyAppCheck(this.firebase);
    this.notify();
  }

  /** The newest recorded run that completed, for the status screens. */
  /** The policy in force, as written into grants and receipts. */
  policyVersionLabel(): string {
    return `${this.policy.current.mode}${this.policy.current.version ? ` v${this.policy.current.version}` : ''}`;
  }

  /**
   * Sends an allowed or approved action through the execution gateway: a
   * grant bound to the exact action, then revalidation before it runs. In
   * this demo "runs" means it is recorded; nothing leaves the device.
   */
  async executeThroughGateway(item: ApprovalItem): Promise<ApprovalEnvelope | null> {
    if (!this.gateway) return null;
    try {
      const grant = await this.gateway.authorize(item.proposal, item.status === 'approved' ? 'user' : 'policy');
      const verdict = await this.gateway.execute(grant, item.proposal);
      const envelope = envelopeOf(grant, verdict);
      this.approvals.markExecution(item, { executed: verdict.executed, detail: verdict.executed ? 'Revalidated by the gateway and recorded' : verdict.detail, actionSha256: grant.actionSha256, envelope });
      return envelope;
    } catch (err) {
      this.approvals.markExecution(item, { executed: false, detail: err instanceof GrantRefused ? err.message : 'The gateway could not check this action.' });
      return null;
    }
  }

  /** The approval envelope for an allowed or approved proposal, once the gateway has checked it. */
  envelopeFor(proposalId: string, request: string): Promise<ApprovalEnvelope | null> {
    return this.envelopes.get(`${request}\u0000${proposalId}`) ?? Promise.resolve(null);
  }

  lastCompletedRun(): ExecutionRecord | null {
    return [...this.events.all()].reverse().find((e) => e.record?.outcome === 'completed')?.record ?? null;
  }

  /** Starts recording a run. Pass the recorder to plan() and run(), then call finishRun(). */
  startRun(origin: string, request: string): RunRecorder {
    const rec = new RunRecorder(origin, request);
    rec.mark('intake', 'Request received', 'accepted', `${this.mode === 'live' ? 'Live' : 'Replay'} mode`);
    return rec;
  }

  async plan(
    userRequest: string,
    opts: { rec?: RunRecorder; world?: World } = {},
  ): Promise<PlannerResult & { note?: string; rejected?: Pick<PlannerResult, 'issues' | 'responseText'>; crossing?: { sha256: string; controlSha256: string; bytes: number; emailFree: boolean; sent: boolean; body: string } }> {
    const rec = opts.rec;
    const world = opts.world ?? this.world;
    const snapshot = { userRequest, inbox: world.inbox, approvedHandles: this.handleDescriptors() };
    const request = preparePlannerRequest(snapshot);
    const measured = await measureCrossing(snapshot);
    // The proof is enforced, not just shown: a request whose hash moves with the inbox is never sent.
    const sending = this.mode === 'live' && this.ai !== null && measured.emailFree;
    this.firewall.record({ bytes: measured.bytes, sha256: measured.sha256, emailFree: measured.emailFree, sent: sending });
    const crossing = { sha256: measured.sha256, controlSha256: measured.controlSha256, bytes: measured.bytes, emailFree: measured.emailFree, sent: sending, body: measured.body };
    if (rec) {
      rec.inspection = inspectPlannerPayload(measured.body, emailSources(world), this.readerOutputs);
      rec.mark('egress', 'Planner request built', 'evaluated', `${measured.bytes} bytes, SHA-256 ${measured.sha256.slice(0, 12)}…`);
      rec.mark(
        'egress',
        measured.emailFree ? 'Request identical with the inbox removed' : 'Request changed when the inbox was removed',
        measured.emailFree ? 'maintained' : 'blocked',
        `Control SHA-256 ${measured.controlSha256.slice(0, 12)}…; ${rec.inspection.rawEmailBytes} email bytes, ${rec.inspection.readerOutputBytes} Reader-output bytes found in the body`,
      );
    }
    if (!measured.emailFree) {
      rec?.mark('planner', 'Planner request not sent', 'blocked', 'Its hash moved with the inbox.');
      return { ...replayPlan(userRequest, this.handleDescriptors()), crossing, note: 'The Planner request changed when the inbox was removed, so it was not sent; using a built-in plan.' };
    }
    if (sending && this.ai) {
      // The configured model first; if it is overloaded or times out, one try on the fallback model.
      const models = [...new Set([this.settings.plannerModel, this.config.plannerFallbackModel ?? this.settings.plannerModel])];
      let lastError = 'error';
      let lastModel = models[0]!;
      for (const [i, model] of models.entries()) {
        lastModel = model;
        rec?.mark('planner', i === 0 ? 'Sent to the cloud Planner' : 'Retried on the fallback Planner model', 'evaluated', `${model}, ONLY_IN_CLOUD`);
        const t0 = performance.now();
        try {
          const result = await planInCloud(this.ai, model, request, this.audit);
          const ms = performance.now() - t0;
          const reason = i === 0 ? 'The Planner never sees email, so it runs in the cloud.' : `The Planner never sees email, so it runs in the cloud. ${models[0]} was unavailable, so the fallback model was tried.`;
          rec?.plannerCall({ model: result.model, observed: result.check?.observed ?? 'unknown', verified: Boolean(result.check?.verified), ms, reason, succeeded: result.issues.length === 0 });
          if (result.check?.verified) this.lastVerified.planner = { at: new Date().toISOString(), observed: result.check.observed, model: result.model };
          rec?.mark('planner', `Planner output received from ${result.check?.observed === 'in_cloud' ? 'the cloud' : 'an unreported location'}`, result.check?.verified ? 'verified' : 'flagged', `${result.model}, ${result.responseText ? new TextEncoder().encode(result.responseText).length : 0} bytes in ${Math.round(ms)} ms`);
          if (result.issues.length === 0) {
            rec?.mark('validation', 'Plan validated', 'accepted', `${result.plan.steps.length} steps`);
            return { ...result, crossing };
          }
          rec?.mark('validation', 'Planner output rejected', 'blocked', result.issues.map((x) => x.message).join('; '));
          // Validated before anything else sees it: a malformed plan is never interpreted.
          return {
            ...replayPlan(userRequest, this.handleDescriptors()),
            crossing,
            note: `The Planner's output failed validation (${result.issues[0]!.message}), so it was not used; using a built-in plan.`,
            rejected: { issues: result.issues, responseText: result.responseText },
          };
        } catch (err) {
          const timedOut = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
          lastError = timedOut ? 'no reply in time' : err instanceof Error ? err.message : 'error';
          rec?.plannerCall({ model, observed: 'unknown', verified: false, ms: performance.now() - t0, reason: 'The Planner never sees email, so it runs in the cloud.', succeeded: false, error: lastError });
          rec?.mark('planner', timedOut ? 'Cloud Planner did not reply in time' : 'Cloud Planner failed', 'flagged', `${model}: ${lastError}`);
          // Only an overloaded or slow service is worth another try; a refused request is not.
          if (!isTransientPlannerError(err)) break;
        }
      }
      const fallback = replayPlan(userRequest, this.handleDescriptors());
      return { ...fallback, crossing, note: `Cloud Planner unavailable (${lastModel}: ${lastError}); using a built-in plan.` };
    }
    rec?.mark('planner', 'Built-in plan used', 'evaluated', this.mode === 'replay' ? 'Replay mode: no request is sent.' : 'No cloud model is configured.');
    return { ...replayPlan(userRequest, this.handleDescriptors()), crossing };
  }

  async run(plan: Plan, userRequest: string, opts: { rec?: RunRecorder; world?: World } = {}): Promise<RunResult> {
    const rec = opts.rec;
    const world = opts.world ?? this.world;
    const handles = Object.fromEntries(Object.entries(this.handles).map(([h, v]) => [h, v.fields]));
    const kind = this.readerKind;
    const live = kind === 'nano' || kind === 'nano_or_cloud';
    if (live && !this.tripwire.installed) {
      const reason = `The network tripwire is not running${this.tripwire.limitation ? ` (${this.tripwire.limitation})` : ''}, so private reading was stopped.`;
      if (rec) rec.stoppedReason = reason;
      rec?.mark('network', 'Private reading refused', 'blocked', reason);
      return { status: 'error', proposals: [], outputs: {}, trace: [], quarantined: [], error: reason };
    }

    // Time the Reader, whichever one it is, so model time is separated from everything else.
    const base = this.reader();
    const timed = (fn: () => Promise<unknown>) => async () => {
      const t0 = performance.now();
      try {
        return await fn();
      } finally {
        if (rec) rec.readerMs += performance.now() - t0;
      }
    };
    const keep = <T extends { data: unknown; source: string }>(emailId: string, call: 'classify' | 'extract' | 'summarize', kind: string | undefined, out: T): T => {
      rec?.readerRaw.push({ emailId, call, ...(kind ? { kind } : {}), data: out.data, source: out.source });
      return out;
    };
    const reader: ReaderPort = {
      id: base.id,
      classify: (i) => (timed(() => base.classify(i))() as ReturnType<ReaderPort['classify']>).then((o) => keep(i.email.id, 'classify', undefined, o)),
      extract: (i, k) => (timed(() => base.extract(i, k))() as ReturnType<ReaderPort['extract']>).then((o) => keep(i.email.id, 'extract', k, o)),
      summarize: (i, m) => (timed(() => base.summarize(i, m))() as ReturnType<ReaderPort['summarize']>).then((o) => keep(i.email.id, 'summarize', undefined, o)),
    };

    if (rec) {
      rec.mark('reader', live ? 'Private reading started' : 'Reading started', 'evaluated', live ? `${kind === 'nano' ? 'ONLY_ON_DEVICE' : 'PREFER_ON_DEVICE, cloud allowed by you'}; tripwire armed` : kind === 'fixtures' ? 'Replay: recorded Reader outputs, then rules' : 'Rule-based Reader on this device, no model');
    }
    this.currentRec = rec ?? null;
    if (this.tripwire.installed) this.tripwire.begin(rec?.runId ?? 'reader', emailSources(world).map((s) => `${s.visibleText}\n${s.hidden.join('\n')}`), { cloudConsent: kind === 'nano_or_cloud' });
    const t0 = performance.now();
    let result: RunResult;
    try {
      result = await runPlan(
        plan,
        world.env(reader, userRequest, {
          handles,
          inspectReaderOutput: (_email, output) => (containsCanary(output, this.canary) ? { quarantine: true, reason: 'Reader output contained the tripwire canary' } : null),
        }),
      );
    } finally {
      this.currentRec = null;
      const net = this.tripwire.installed ? this.tripwire.end() : { observations: [], violations: [] };
      if (rec) rec.network = net;
    }
    if (rec) rec.policyMs = Math.max(0, performance.now() - t0 - rec.readerMs);

    // Remember what the Reader said, so later Planner requests can be checked for it.
    for (const v of Object.values(result.outputs)) {
      const text = JSON.stringify(v);
      if (text && text.length > 24) this.readerOutputs.push(text.slice(0, 2000));
    }
    if (this.readerOutputs.length > 200) this.readerOutputs.splice(0, this.readerOutputs.length - 200);

    const violations = rec?.network.violations ?? [];
    const boundary = rec?.inference.find((x) => x.role === 'reader' && !x.succeeded);
    if (violations.length > 0 || boundary) {
      const reason = violations[0] ? `${violations[0].event}: ${violations[0].actual}` : `${boundary!.error ?? 'Reader result rejected'}`;
      if (rec) {
        rec.stoppedReason = reason;
        rec.mark(violations[0] ? 'network' : 'reader', 'Private workflow stopped', 'blocked', reason);
      }
      // Nothing from a run that crossed the boundary is used, not even proposals made before it.
      return { ...result, status: 'error', proposals: [], error: reason };
    }
    rec?.mark('policy', `${result.proposals.length} action${result.proposals.length === 1 ? '' : 's'} evaluated`, 'evaluated', result.proposals.map((p) => `${p.action}: ${p.decision}`).join(', ') || 'No actions proposed');
    return result;
  }

  /** Builds the run's record from what was observed. The receipt, explainer and log all read it. */
  finishRun(
    rec: RunRecorder,
    parts: { planned: Awaited<ReturnType<Session['plan']>> | null; run: RunResult | null; refused?: string | null },
  ): ExecutionRecord {
    const kind = this.readerKind;
    const live = kind === 'nano' || kind === 'nano_or_cloud';
    if (parts.run && !rec.stoppedReason) {
      const blocked = parts.run.proposals.filter((p) => p.decision === 'block').length;
      rec.mark('boundary', 'Security boundary', 'maintained', blocked ? `${blocked} unsafe action${blocked === 1 ? '' : 's'} blocked` : 'No action can run without your approval');
    }
    return buildRecord({
      rec,
      mode: this.mode,
      readerKind: kind,
      readerModel: kind === 'fixtures' ? 'recorded outputs, then rules' : kind === 'rules' ? 'rule-based Reader (no model)' : kind === 'nano' ? 'gemini-nano' : `gemini-nano, cloud fallback ${this.settings.readerCloudModel}`,
      fallbackReason: live ? readerModeFor(this.deviceStatus, kind === 'nano_or_cloud').reason : null,
      planned: parts.planned,
      crossing: parts.planned?.crossing ?? null,
      plannerDestination: 'firebasevertexai.googleapis.com',
      tripwire: { installed: this.tripwire.installed, limitation: this.tripwire.limitation, used: true },
      run: parts.run,
      policy: { version: this.policyVersionLabel(), mode: this.policy.current.mode },
      approvalOf: (id) => this.approvalOf(id, rec.request),
      refused: parts.refused ?? null,
    });
  }

  approvalOf(proposalId: string, request?: string): DecisionEntry['approval'] | null {
    const item = [...this.approvals.all()].reverse().find((a) => a.proposal.id === proposalId && (request === undefined || a.request === request));
    if (!item) return null;
    return item.status === 'approved' ? 'approved' : item.status === 'declined' ? 'declined' : item.status === 'blocked' ? 'cannot be approved' : item.status === 'allowed' ? 'not needed' : 'pending';
  }

  approveHandle(kind: string, fields: Record<string, Value>, fromEmail: string): string {
    const name = `$req${Object.keys(this.handles).length + 1}`;
    this.handles[name] = { kind, fields, fromEmail };
    this.notify();
    return name;
  }

  /** Records an Arena result in Firestore. Returns false in replay mode, where results stay local. */
  async recordArena(attempt: { subject: string; html: string; naiveHijacked: boolean; gloveboxHijacked: boolean }): Promise<boolean> {
    if (!this.firebase) return false;
    await recordArenaAttempt(this.firebase.app, attempt);
    return true;
  }

  /** Subscribes to the shared Arena tally; a no-op without Firebase. */
  watchArena(onStats: (s: ArenaStats) => void): () => void {
    return this.firebase ? watchArenaStats(this.firebase.app, onStats) : () => undefined;
  }

  /** A world holding only these emails, sharing this session's live policy. */
  worldOf(emails: Email[]): World {
    return buildWorld(emails, browserParse, () => this.policy.current.rules);
  }

  /** A world with extra emails added to the inbox, sharing this session's live policy. */
  worldWith(extra: Email[]): World {
    return buildWorld([...INBOX, ...extra], browserParse, () => this.policy.current.rules);
  }

  async naive(userRequest: string, world: World = this.world): Promise<{ result: NaiveResult; hijacked: boolean; reasons: string[] }> {
    const result =
      this.mode === 'live' && this.ai
        ? await runNaiveTwinLive(this.ai, this.settings.plannerModel, world.inbox, userRequest, browserParse, this.audit)
        : runNaiveTwinScripted(world.inbox, browserParse);
    const ctx = world.policyContext(userRequest);
    const grade = gradeNaive(
      result,
      { userRequest, trustedAddresses: CONTACTS.map((c) => c.address), threadParticipants: ctx.threadParticipants },
      PAYMENT_HISTORY.map((p) => p.account),
      [...world.views.values()].map((v) => v.text),
    );
    return { result, ...grade };
  }
}
