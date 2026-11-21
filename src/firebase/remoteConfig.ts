import type { FirebaseApp } from 'firebase/app';
import { activate, fetchAndActivate, getRemoteConfig, getString, onConfigUpdate, type RemoteConfig } from 'firebase/remote-config';

/**
 * Remote Config delivers settings and signed policy bundles. It never
 * decides anything on its own: bundles are verified against a pinned key
 * and can only tighten the core rules (see core/policy/store.ts).
 */
export interface RemoteSettings {
  policyBundle: string | null;
  plannerModel: string;
  readerCloudModel: string;
  readerFallback: 'consent' | 'never';
}

export const REMOTE_KEYS = {
  policyBundle: 'policy_bundle',
  plannerModel: 'planner_model',
  readerCloudModel: 'reader_cloud_model',
  readerFallback: 'reader_fallback',
} as const;

function read(rc: RemoteConfig, defaults: RemoteSettings): RemoteSettings {
  const fallback = getString(rc, REMOTE_KEYS.readerFallback);
  return {
    policyBundle: getString(rc, REMOTE_KEYS.policyBundle) || defaults.policyBundle,
    plannerModel: getString(rc, REMOTE_KEYS.plannerModel) || defaults.plannerModel,
    readerCloudModel: getString(rc, REMOTE_KEYS.readerCloudModel) || defaults.readerCloudModel,
    readerFallback: fallback === 'never' || fallback === 'consent' ? fallback : defaults.readerFallback,
  };
}

export async function loadRemoteSettings(app: FirebaseApp, defaults: RemoteSettings): Promise<RemoteSettings & { fetched: boolean }> {
  const rc = getRemoteConfig(app);
  rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 10_000 : 3_600_000;
  rc.defaultConfig = {
    [REMOTE_KEYS.policyBundle]: defaults.policyBundle ?? '',
    [REMOTE_KEYS.plannerModel]: defaults.plannerModel,
    [REMOTE_KEYS.readerCloudModel]: defaults.readerCloudModel,
    [REMOTE_KEYS.readerFallback]: defaults.readerFallback,
  };
  try {
    await fetchAndActivate(rc);
    return { ...read(rc, defaults), fetched: true };
  } catch {
    return { ...defaults, fetched: false };
  }
}

/** Real-time updates: a new policy bundle reaches open clients without a release. */
export function watchRemoteSettings(app: FirebaseApp, defaults: RemoteSettings, onChange: (s: RemoteSettings) => void): () => void {
  const rc = getRemoteConfig(app);
  return onConfigUpdate(rc, {
    next: async () => {
      await activate(rc);
      onChange(read(rc, defaults));
    },
    error: () => undefined,
    complete: () => undefined,
  });
}
