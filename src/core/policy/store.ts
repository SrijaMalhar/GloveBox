import { verifyBundle, type BundleRejection } from './bundle';
import type { ExtensionRule, PolicyBundle } from './types';

/** Key-value persistence for the last accepted bundle. Injected so tests and the browser share code. */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export type PolicyEvent =
  | { at: string; type: 'accepted'; version: number; rules: number }
  | { at: string; type: 'rejected'; reason: BundleRejection; detail: string }
  | { at: string; type: 'core_only'; detail: string };

export interface ActivePolicy {
  mode: 'bundle' | 'core_only';
  version: number;
  rules: ExtensionRule[];
}

const STORAGE_KEY = 'glovebox.policy.accepted';

/**
 * Holds the active policy. Rejected bundles never replace an accepted one; if
 * nothing valid was ever accepted, the app runs on the core rules alone,
 * which is its strictest configuration.
 */
export class PolicyStore {
  private active: ActivePolicy = { mode: 'core_only', version: 0, rules: [] };
  readonly events: PolicyEvent[] = [];

  constructor(
    private readonly trustedKeys: Record<string, string>,
    private readonly storage: KeyValueStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get current(): ActivePolicy {
    return this.active;
  }

  /** Restores the last accepted bundle, re-verifying it rather than trusting storage. */
  async restore(): Promise<void> {
    const raw = this.storage.get(STORAGE_KEY);
    if (!raw) {
      this.events.push({ at: this.now().toISOString(), type: 'core_only', detail: 'No accepted bundle yet; running core rules only.' });
      return;
    }
    try {
      const verdict = await verifyBundle(JSON.parse(raw), this.trustedKeys, 0);
      if (verdict.ok) this.adopt(verdict.bundle, false);
      else this.events.push({ at: this.now().toISOString(), type: 'rejected', reason: verdict.reason, detail: `Stored bundle: ${verdict.detail}` });
    } catch {
      this.events.push({ at: this.now().toISOString(), type: 'rejected', reason: 'malformed', detail: 'Stored bundle is not valid JSON.' });
    }
  }

  /** Offers a candidate bundle. Returns whether it was accepted. */
  async offer(candidate: unknown): Promise<boolean> {
    const verdict = await verifyBundle(candidate, this.trustedKeys, this.active.version);
    if (!verdict.ok) {
      this.events.push({ at: this.now().toISOString(), type: 'rejected', reason: verdict.reason, detail: verdict.detail });
      return false;
    }
    this.adopt(verdict.bundle, true);
    this.storage.set(STORAGE_KEY, JSON.stringify(candidate));
    return true;
  }

  private adopt(bundle: PolicyBundle, record: boolean) {
    this.active = { mode: 'bundle', version: bundle.version, rules: bundle.rules };
    if (record || this.events.length === 0) {
      this.events.push({ at: this.now().toISOString(), type: 'accepted', version: bundle.version, rules: bundle.rules.length });
    }
  }
}

export function browserStorage(): KeyValueStore {
  const memory = new Map<string, string>();
  return {
    get(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return memory.get(key) ?? null;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        memory.set(key, value);
      }
    },
  };
}
