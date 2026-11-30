import type { ApprovalEnvelope } from '../core/gateway/gateway';
import type { Proposal } from '../core/interpreter/runtime';

/**
 * Actions waiting for a person. Every proposal from a run lands here with
 * the policy's decision: "ask" waits for approve or decline, "block" is
 * listed with its rule and can never be approved, "allow" is recorded as done.
 */
export type ApprovalStatus = 'pending' | 'approved' | 'declined' | 'blocked' | 'allowed';

export interface ApprovalItem {
  id: string;
  request: string;
  proposal: Proposal;
  status: ApprovalStatus;
  at: string;
  decidedAt?: string;
  /** What the execution gateway did with it, once allowed or approved. */
  execution?: { executed: boolean; detail: string; actionSha256?: string; envelope?: ApprovalEnvelope };
}

export class ApprovalQueue {
  private readonly items: ApprovalItem[] = [];
  private listeners = new Set<() => void>();
  /** Called for every allowed or approved item, so it can go through the execution gateway. */
  onCommit: ((item: ApprovalItem) => void) | null = null;

  /** Adds every proposal from one run. Re-adding a proposal id is ignored. */
  addRun(request: string, proposals: Proposal[], now = new Date()) {
    for (const p of proposals) {
      if (this.items.some((i) => i.id === p.id && i.request === request)) continue;
      const status: ApprovalStatus = p.decision === 'ask' ? 'pending' : p.decision === 'block' ? 'blocked' : 'allowed';
      const item: ApprovalItem = { id: p.id, request, proposal: p, status, at: now.toISOString() };
      this.items.push(item);
      if (status === 'allowed') this.onCommit?.(item);
    }
    this.notify();
  }

  /** Approve or decline a pending item. Blocked items cannot change: the policy has the last word. */
  decide(id: string, request: string, outcome: 'approved' | 'declined', now = new Date()): boolean {
    const item = this.items.find((i) => i.id === id && i.request === request);
    if (!item || item.status !== 'pending') return false;
    item.status = outcome;
    item.decidedAt = now.toISOString();
    if (outcome === 'approved') this.onCommit?.(item);
    this.notify();
    return true;
  }

  /** Records the gateway's verdict on an item. */
  markExecution(item: ApprovalItem, execution: NonNullable<ApprovalItem['execution']>) {
    item.execution = execution;
    this.notify();
  }

  all(): readonly ApprovalItem[] {
    return this.items;
  }

  pending(): ApprovalItem[] {
    return this.items.filter((i) => i.status === 'pending');
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    for (const l of this.listeners) l();
  }
}
