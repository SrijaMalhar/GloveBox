import { getGenerativeModel, InferenceMode, type AI, type GenerativeModel } from 'firebase/ai';
import type { EgressAudit } from '../core/egress/audit';
import { sha256Hex } from '../core/hash';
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
  const system = readerSystemPrompt(opts.canary);
  const models = new Map<string, GenerativeModel>();
  const disagreements = new Map<string, string[]>();

  const modelFor = (key: string, schema: JsonSchema): GenerativeModel => {
    const existing = models.get(key);
    if (existing) return existing;
    const model = getGenerativeModel(opts.ai, {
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
      },
    });
    models.set(key, model);
    return model;
  };

  const call = async (key: string, schema: JsonSchema, prompt: string): Promise<{ data: Record<string, unknown>; source: ReaderSource }> => {
    const result = await modelFor(key, schema).generateContent(prompt);
    const source: ReaderSource = result.response.inferenceSource === 'in_cloud' ? 'in_cloud' : 'on_device';
    if (source === 'in_cloud') {
      opts.audit.record({
        purpose: 'reader_fallback',
        model: opts.cloudModel,
        requestedMode: mode,
        inferenceSource: 'in_cloud',
        bodySha256: await sha256Hex(prompt),
        bytes: new TextEncoder().encode(prompt).length,
      });
    }
    return { data: parseModelJson(result.response.text()), source };
  };

  return {
    id: `gemini-nano-${mode}`,
    disagreements,
    async initialize(onProgress) {
      await modelFor('classify', CLASSIFY_SCHEMA).initializeDeviceModel(onProgress);
    },
    async classify({ visibleText }) {
      const out = await call('classify', CLASSIFY_SCHEMA, classifyPrompt(visibleText));
      return { data: { category: String(out.data.category ?? '') }, source: out.source };
    },
    async extract({ email, visibleText }, kind: ExtractKind) {
      const schema = extractSchema(kind);
      const first = await call(`extract:${kind}`, schema, extractPrompt(kind, visibleText, 'fields'));
      if (!opts.consensus) return { data: first.data as ExtractedFields, source: first.source };
      const second = await call(`extract:${kind}`, schema, extractPrompt(kind, visibleText, 'questions'));
      const merged = reconcile(EXTRACT_FIELDS[kind], first.data as ExtractedFields, second.data as ExtractedFields);
      if (merged.disagreements.length > 0) disagreements.set(`${email.id}:${kind}`, merged.disagreements);
      const requestKind = (first.data as ExtractedFields).requestKind ?? null;
      const source: ReaderSource = first.source === 'in_cloud' || second.source === 'in_cloud' ? 'in_cloud' : 'on_device';
      return { data: { ...merged.fields, ...(kind === 'request' ? { requestKind } : {}) }, source };
    },
    async summarize({ visibleText }, maxChars) {
      const out = await call(`summarize:${maxChars}`, summarySchema(maxChars), summarizePrompt(visibleText, maxChars));
      return { data: { summary: String(out.data.summary ?? '') }, source: out.source };
    },
  };
}
