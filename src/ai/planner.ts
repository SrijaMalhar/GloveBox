import { getGenerativeModel, InferenceMode, type AI } from 'firebase/ai';
import type { EgressAudit } from '../core/egress/audit';
import { assertEgressAllowed, requestDigest, type PlannerRequest } from '../core/egress/firewall';
import { validatePlan, type Plan, type PlanIssue } from '../core/plan/ir';
import { fromWire, planWireJsonSchema } from '../core/plan/wire';
import { parseModelJson } from './json';
import { PLANNER_SYSTEM_PROMPT } from './prompts';

export interface PlannerResult {
  plan: Plan;
  source: 'in_cloud' | 'fixture';
  model: string;
  issues: PlanIssue[];
  digest?: { sha256: string; bytes: number };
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
  const result = await planner.generateContent(digest.body);
  audit.record({
    purpose: 'plan',
    model,
    requestedMode: InferenceMode.ONLY_IN_CLOUD,
    inferenceSource: result.response.inferenceSource === 'on_device' ? 'on_device' : 'in_cloud',
    bodySha256: digest.sha256,
    bytes: digest.bytes,
  });
  const plan = fromWire(parseModelJson(result.response.text()));
  return { plan, source: 'in_cloud', model, issues: validatePlan(plan), digest: { sha256: digest.sha256, bytes: digest.bytes } };
}
