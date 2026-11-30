import { getGenerativeModel, InferenceMode, type AI, type ModelParams, type HybridParams } from 'firebase/ai';
import type { EgressAudit } from '../core/egress/audit';
import { sha256Hex } from '../core/hash';
import { checkReaderSource, InferenceBoundaryError, observedSource, type FallbackRecord, type RequestedMode, type SourceCheck } from '../core/inference/verify';
import type { ExtractKind } from '../core/plan/ir';
import { reconcile } from '../core/reader/consensus';
import { EXTRACT_FIELDS, type ExtractedFields, type ReaderPort, type ReaderSource } from '../core/reader/port';
import { parseModelJson } from './json';
import { classifyPrompt, extractPrompt, readerSystemPrompt, summarizePrompt } from './prompts';
import { CLASSIFY_SCHEMA, extractSchema, summarySchema, type JsonSchema } from './schemas';

export interface LiveReaderOptions {
  ai: AI;
  /** When false the Reader is ONLY_ON_DEVICE: no email text can reach the cloud. */
  allowCloudFallback: boolean;
  cloudModel: string;
  canary: string;
  /** Read every extraction twice with independent prompts and keep only agreements. */
  consensus: boolean;
  audit: EgressAudit;
  /** What Chrome reported before reading, for the fallback record. */
  localAvailability?: () => string;
  /** Why this mode was chosen, for the fallback record. */
  modeReason?: string;
  /** Called for every model call, accepted or not. */
  onInference?: (call: ReaderCall) => void;
  /** Called as a Reader call starts, with a plain description, so a slow on-device call shows as progress. */
  onStart?: (step: { operation: string; label: string }) => void;
  /** Test seam: builds the model. Defaults to Firebase AI Logic. */
  makeModel?: (params: HybridParams) => ReaderModel;
  /** How long one Reader call may take before the run stops. Defaults to READER_TIMEOUT_MS. */
  timeoutMs?: number;
}

/**
 * How long one Reader call may take. Gemini Nano's first call can be slow
 * while Chrome loads the model, so this is generous; past it the run stops
 * with the reason recorded, and nothing falls back to the cloud.
 */
export const READER_TIMEOUT_MS = 90_000;

/** The part of a Firebase generative model the Reader uses. */
export interface ReaderModel {
  generateContent(prompt: string): Promise<{ response: { text(): string; inferenceSource?: unknown } }>;
  initializeDeviceModel(onProgress?: (fraction: number) => void): Promise<void>;
}

/** One Reader model call, as observed. */
export interface ReaderCall extends FallbackRecord {
  model: string;
  startedAt: number;
  ms: number;
  check: SourceCheck | null;
  error?: string;
}

export interface LiveReader extends ReaderPort {
  initialize(onProgress?: (fraction: number) => void): Promise<void>;
  readonly disagreements: Map<string, string[]>;
}

/**
 * The quarantined Reader on Gemini Nano through Firebase AI Logic.
 *
 * Every call is single-turn, tool-less and schema-locked: the on-device
 * constraints most apps work around are exactly the properties a quarantined
 * reader needs. The actual location of each call is taken from
 * `inferenceSource`, and any cloud fallback is written to the egress audit.
 */
export function createLiveReader(opts: LiveReaderOptions): LiveReader {
  const mode = opts.allowCloudFallback ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.ONLY_ON_DEVICE;
  const requested = mode as RequestedMode;
  const system = readerSystemPrompt(opts.canary);
  const make = opts.makeModel ?? ((params: HybridParams) => getGenerativeModel(opts.ai, params) as unknown as ReaderModel);
  const models = new Map<string, ReaderModel>();
  const disagreements = new Map<string, string[]>();

  const modelFor = (key: string, schema: JsonSchema): ReaderModel => {
    const existing = models.get(key);
    if (existing) return existing;
    const model = make({
      mode,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
          initialPrompts: [{ role: 'system', content: [{ type: 'text', value: system }] }],
        },
        promptOptions: { responseConstraint: schema },
      },
      inCloudParams: {
        model: opts.cloudModel,
        systemInstruction: system,
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0 },
      } as ModelParams,
    });
    models.set(key, model);
    return model;
  };

  const call = async (key: string, schema: JsonSchema, prompt: string, label: string): Promise<{ data: Record<string, unknown>; source: ReaderSource }> => {
    opts.onStart?.({ operation: key, label });
    const startedAt = Date.now();
    const t0 = performance.now();
    const record = (observed: ReaderCall['observed'], check: SourceCheck | null, succeeded: boolean, error?: string) =>
      opts.onInference?.({
        operation: key,
        localAvailability: opts.localAvailability?.() ?? 'unknown',
        cloudConsent: opts.allowCloudFallback,
        requested,
        reason: opts.modeReason ?? '',
        observed,
        succeeded,
        model: observed === 'in_cloud' ? opts.cloudModel : 'gemini-nano',
        startedAt,
        ms: performance.now() - t0,
        check,
        ...(error ? { error } : {}),
      });

    let result: Awaited<ReturnType<ReaderModel['generateContent']>>;
    const limit = opts.timeoutMs ?? READER_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      result = await Promise.race([
        modelFor(key, schema).generateContent(prompt),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Gemini Nano did not answer within ${Math.round(limit / 1000)} s, so the run stopped instead of waiting`)), limit);
        }),
      ]);
    } catch (err) {
      // ONLY_ON_DEVICE throws when Gemini Nano cannot run: the run stops, nothing falls back.
      const message = err instanceof Error ? err.message : String(err);
      record('unknown', null, false, message);
      throw new Error(`The on-device Reader could not run: ${message}`);
    } finally {
      clearTimeout(timer);
    }

    const observed = observedSource(result.response.inferenceSource);
    if (observed === 'in_cloud') {
      opts.audit.record({
        purpose: 'reader_fallback',
        model: opts.cloudModel,
        requestedMode: mode,
        inferenceSource: 'in_cloud',
        bodySha256: await sha256Hex(prompt),
        bytes: new TextEncoder().encode(prompt).length,
      });
    }
    const check = checkReaderSource(requested, observed, opts.allowCloudFallback);
    record(observed, check, check.ok, check.ok ? undefined : check.reason);
    // Fail closed: a result from an unexpected or unreported location is discarded, never parsed.
    if (!check.ok) throw new InferenceBoundaryError(check);
    return { data: parseModelJson(result.response.text()), source: observed === 'in_cloud' ? 'in_cloud' : 'on_device' };
  };

  return {
    id: `gemini-nano-${mode}`,
    disagreements,
    async initialize(onProgress) {
      await modelFor('classify', CLASSIFY_SCHEMA).initializeDeviceModel(onProgress);
    },
    async classify({ visibleText }) {
      const out = await call('classify', CLASSIFY_SCHEMA, classifyPrompt(visibleText), 'sorting the email');
      return { data: { category: String(out.data.category ?? '') }, source: out.source };
    },
    async extract({ email, visibleText }, kind: ExtractKind) {
      const schema = extractSchema(kind);
      const first = await call(`extract:${kind}`, schema, extractPrompt(kind, visibleText, 'fields'), `reading the ${kind} details`);
      if (!opts.consensus) return { data: first.data as ExtractedFields, source: first.source };
      const second = await call(`extract:${kind}`, schema, extractPrompt(kind, visibleText, 'questions'), `reading the ${kind} details a second, independent way`);
      const merged = reconcile(EXTRACT_FIELDS[kind], first.data as ExtractedFields, second.data as ExtractedFields);
      if (merged.disagreements.length > 0) disagreements.set(`${email.id}:${kind}`, merged.disagreements);
      const requestKind = (first.data as ExtractedFields).requestKind ?? null;
      const source: ReaderSource = first.source === 'in_cloud' || second.source === 'in_cloud' ? 'in_cloud' : 'on_device';
      return { data: { ...merged.fields, ...(kind === 'request' ? { requestKind } : {}) }, source };
    },
    async summarize({ visibleText }, maxChars) {
      const out = await call(`summarize:${maxChars}`, summarySchema(maxChars), summarizePrompt(visibleText, maxChars), 'summarizing the email');
      return { data: { summary: String(out.data.summary ?? '') }, source: out.source };
    },
  };
}
