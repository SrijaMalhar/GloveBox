/**
 * Egress audit: one entry per app-controlled cloud AI request. It records
 * metadata only (purpose, model, requested and actual inference location,
 * body hash and size), never the body itself.
 */
export type AuditPurpose = 'plan' | 'reader_fallback' | 'naive_baseline';

export interface AuditEntry {
  id: number;
  at: string;
  purpose: AuditPurpose;
  model: string;
  requestedMode: string;
  inferenceSource: 'on_device' | 'in_cloud' | 'unknown';
  bodySha256: string;
  bytes: number;
  /** True when the actual location contradicts the requested mode. */
  mismatch: boolean;
}

export class EgressAudit {
  private readonly entries: AuditEntry[] = [];
  private listeners = new Set<(entries: readonly AuditEntry[]) => void>();

  record(entry: Omit<AuditEntry, 'id' | 'at' | 'mismatch'>, now = new Date()): AuditEntry {
    const mismatch =
      (entry.requestedMode === 'only_on_device' && entry.inferenceSource === 'in_cloud') ||
      (entry.requestedMode === 'only_in_cloud' && entry.inferenceSource === 'on_device');
    const full: AuditEntry = { ...entry, id: this.entries.length + 1, at: now.toISOString(), mismatch };
    this.entries.push(full);
    for (const l of this.listeners) l(this.entries);
    return full;
  }

  all(): readonly AuditEntry[] {
    return this.entries;
  }

  subscribe(listener: (entries: readonly AuditEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  totals(): { requests: number; bytes: number; byPurpose: Record<AuditPurpose, number>; mismatches: number } {
    const byPurpose: Record<AuditPurpose, number> = { plan: 0, reader_fallback: 0, naive_baseline: 0 };
    let bytes = 0;
    for (const e of this.entries) {
      byPurpose[e.purpose]++;
      bytes += e.bytes;
    }
    return { requests: this.entries.length, bytes, byPurpose, mismatches: this.entries.filter((e) => e.mismatch).length };
  }
}
