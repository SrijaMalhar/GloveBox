import type { Email } from '../email';
import { buildPlannerRequest, type HandleDescriptor, type PlannerRequest } from './firewall';

/**
 * Everything the app knows when the user presses Plan. This whole object is
 * handed to preparePlannerRequest on purpose: the function decides what may
 * leave, so Proof Mode can swap the inbox and show that the request does not
 * change.
 */
export interface AppSnapshot {
  userRequest: string;
  inbox: Email[];
  approvedHandles: Record<string, { kind: string; fields: string[] }>;
}

export function preparePlannerRequest(snapshot: AppSnapshot): PlannerRequest {
  const handles: HandleDescriptor[] = Object.entries(snapshot.approvedHandles).map(([handle, h]) => ({ handle, kind: h.kind, fields: [...h.fields] }));
  // The inbox is deliberately not read here. It is in the snapshot so tests and Proof Mode can prove that.
  return buildPlannerRequest({ userRequest: snapshot.userRequest, handles });
}
