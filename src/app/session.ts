import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import { gradeNaive, runNaiveTwinLive, runNaiveTwinScripted, type NaiveResult } from '../ai/naiveTwin';
import { planInCloud, type PlannerResult } from '../ai/planner';
import { createLiveReader, type LiveReader } from '../ai/reader';
import { fixtureReader, replayPlan } from '../ai/replay';
import { layeredReader, ruleReader } from '../ai/ruleReader';
import { deviceModelStatus, type DeviceModelStatus } from '../ai/deviceModel';
import { readConfig, runMode, type AppConfig, type RunMode } from '../config/env';
import { TRUSTED_POLICY_KEYS } from '../config/policyKeys';
import { EgressAudit } from '../core/egress/audit';
import { requestDigest } from '../core/egress/firewall';
import { preparePlannerRequest } from '../core/egress/plannerCall';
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
import { initFirebase, type FirebaseHandles } from '../firebase/app';
import { recordArenaAttempt, syncAuditEntry, watchArenaStats, type ArenaStats } from '../firebase/firestore';
import { loadRemoteSettings, watchRemoteSettings, type RemoteSettings } from '../firebase/remoteConfig';
import { ApprovalQueue } from './approvals';
import { FirewallLog, measureCrossing } from './firewallLog';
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
  readonly canary = createCanary();
  readonly world: World;
  readonly handles: Record<string, ApprovedHandle> = {};
  deviceStatus: DeviceModelStatus = 'unsupported';
  cloudReaderConsent = false;
  settings: RemoteSettings;
  private liveReader: LiveReader | null = null;
  private listeners = new Set<() => void>();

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

  static async create(): Promise<Session> {
    const config = readConfig();
    const firebase = initFirebase(config);
    const ai = firebase ? getAI(firebase.app, { backend: new GoogleAIBackend() }) : null;
    const policy = new PolicyStore(TRUSTED_POLICY_KEYS, browserStorage());
    await policy.restore();
    await policy.offer(shippedBundle);
    const session = new Session(config, runMode(config), firebase, ai, policy);
    session.deviceStatus = await deviceModelStatus();
    if (firebase) await session.connectRemote(firebase);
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

  async plan(userRequest: string): Promise<PlannerResult & { note?: string; rejected?: Pick<PlannerResult, 'issues' | 'responseText'> }> {
    const snapshot = { userRequest, inbox: this.world.inbox, approvedHandles: this.handleDescriptors() };
    const request = preparePlannerRequest(snapshot);
    const crossing = await measureCrossing(snapshot);
    // The proof is enforced, not just shown: a request whose hash moves with the inbox is never sent.
    const sending = this.mode === 'live' && this.ai !== null && crossing.emailFree;
    this.firewall.record({ ...crossing, sent: sending });
    if (!crossing.emailFree) {
      return { ...replayPlan(userRequest, this.handleDescriptors()), note: 'The Planner request changed when the inbox was removed, so it was not sent; using a built-in plan.' };
    }
    if (sending && this.ai) {
      try {
        const result = await planInCloud(this.ai, this.settings.plannerModel, request, this.audit);
        if (result.issues.length === 0) return result;
        // Validated before anything else sees it: a malformed plan is never interpreted.
        return {
          ...replayPlan(userRequest, this.handleDescriptors()),
          note: `The Planner's output failed validation (${result.issues[0]!.message}), so it was not used; using a built-in plan.`,
          rejected: { issues: result.issues, responseText: result.responseText },
        };
      } catch (err) {
        const fallback = replayPlan(userRequest, this.handleDescriptors());
        return { ...fallback, note: `Cloud Planner unavailable (${err instanceof Error ? err.message : 'error'}); using a built-in plan.` };
      }
    }
    return replayPlan(userRequest, this.handleDescriptors());
  }

  async run(plan: Plan, userRequest: string): Promise<RunResult> {
    const handles = Object.fromEntries(Object.entries(this.handles).map(([h, v]) => [h, v.fields]));
    return runPlan(
      plan,
      this.world.env(this.reader(), userRequest, {
        handles,
        inspectReaderOutput: (_email, output) => (containsCanary(output, this.canary) ? { quarantine: true, reason: 'Reader output contained the tripwire canary' } : null),
      }),
    );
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
