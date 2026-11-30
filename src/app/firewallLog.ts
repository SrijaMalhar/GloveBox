import type { Email } from '../core/email';
import { requestDigest, type PlannerRequest } from '../core/egress/firewall';
import { preparePlannerRequest, type AppSnapshot } from '../core/egress/plannerCall';

/**
 * One Planner request as it reached the egress firewall.
 *
 * `emailFree` is measured, not assumed: the same request is rebuilt with an
 * empty inbox and the two SHA-256 digests are compared. If any byte of email
 * had found its way in, the digests would differ.
 */
export interface Crossing {
  id: number;
  at: string;
  bytes: number;
  sha256: string;
  emailFree: boolean;
  /** False in replay mode: the request was built and checked, but nothing was sent. */
  sent: boolean;
}

export async function measureCrossing(
  snapshot: AppSnapshot,
  prepare: (snapshot: AppSnapshot) => PlannerRequest = preparePlannerRequest,
): Promise<Omit<Crossing, 'id' | 'at' | 'sent'> & { controlSha256: string; body: string }> {
  const real = await requestDigest(prepare(snapshot));
  const control = await requestDigest(prepare({ ...snapshot, inbox: [] as Email[] }));
  return { bytes: real.bytes, sha256: real.sha256, emailFree: real.sha256 === control.sha256, controlSha256: control.sha256, body: real.body };
}

export class FirewallLog {
  private readonly entries: Crossing[] = [];
  private listeners = new Set<(entries: readonly Crossing[]) => void>();

  record(entry: Omit<Crossing, 'id' | 'at'>, now = new Date()): Crossing {
    const full: Crossing = { ...entry, id: this.entries.length + 1, at: now.toISOString() };
    this.entries.push(full);
    for (const l of this.listeners) l(this.entries);
    return full;
  }

  all(): readonly Crossing[] {
    return this.entries;
  }

  subscribe(listener: (entries: readonly Crossing[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  totals(): { built: number; sent: number; bytesSent: number; emailBytes: number; leaks: number } {
    let sent = 0;
    let bytesSent = 0;
    let leaks = 0;
    for (const e of this.entries) {
      if (e.sent) {
        sent++;
        bytesSent += e.bytes;
      }
      if (!e.emailFree) leaks++;
    }
    // A request that changed with the inbox is counted in full: we cannot say which of its bytes came from email.
    const emailBytes = this.entries.filter((e) => !e.emailFree).reduce((n, e) => n + e.bytes, 0);
    return { built: this.entries.length, sent, bytesSent, emailBytes, leaks };
  }
}
