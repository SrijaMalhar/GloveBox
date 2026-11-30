import { getGenerativeModel, InferenceMode, type AI } from 'firebase/ai';
import type { EgressAudit } from '../core/egress/audit';
import { assertEgressAllowed, requestDigest, type PlannerRequest } from '../core/egress/firewall';
import { validatePlan, type Plan, type PlanIssue } from '../core/plan/ir';
import { fromWire, planWireJsonSchema } from '../core/plan/wire';
import { checkPlannerSource, InferenceBoundaryError, observedSource, type SourceCheck } from '../core/inference/verify';
import { parseModelJson } from './json';
import { PLANNER_SYSTEM_PROMPT } from './prompts';

export interface PlannerResult {
  plan: Plan;
  source: 'in_cloud' | 'fixture';
  model: string;
  issues: PlanIssue[];
  digest?: { sha256: string; bytes: number };
  /** Where the SDK said the call ran, checked; absent for built-in plans. */
  check?: SourceCheck;
  /** The model's raw text, kept so the evidence views can show it. */
  responseText?: string;
  ms?: number;
}

/**
 * The privileged Planner: Gemini in the cloud, ONLY_IN_CLOUD, with
 * structured output in the Plan IR wire format. It receives only what the
 * egress firewall built, which is checked again right before sending.
 */
export async function planInCloud(ai: AI, model: string, request: PlannerRequest, audit: EgressAudit): Promise<PlannerResult> {
  assertEgressAllowed(request);
  const digest = await requestDigest(request);
  const planner = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model,
      systemInstruction: PLANNER_SYSTEM_PROMPT,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: planWireJsonSchema(), temperature: 0 },
    },
  });
  const t0 = performance.now();
  const result = await planner.generateContent(digest.body);
  const ms = performance.now() - t0;
  const observed = observedSource(result.response.inferenceSource);
  audit.record({
    purpose: 'plan',
    model,
    requestedMode: InferenceMode.ONLY_IN_CLOUD,
    inferenceSource: observed,
    bodySha256: digest.sha256,
    bytes: digest.bytes,
  });
  const check = checkPlannerSource(observed);
  if (!check.ok) throw new InferenceBoundaryError(check);
  const responseText = result.response.text();
  // Malformed output decodes to an empty plan, which validation refuses; nothing is guessed.
  const plan = fromWire(parseModelJson(responseText));
  const issues = validatePlan(plan);
  if (plan.steps.length === 0) issues.push({ path: 'steps', message: 'The Planner returned no usable steps.' });
  return { plan, source: 'in_cloud', model, issues, digest: { sha256: digest.sha256, bytes: digest.bytes }, check, responseText, ms };
}
