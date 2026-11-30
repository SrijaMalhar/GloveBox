/**
 * Typed access to build-time configuration.
 *
 * Glovebox runs in one of two modes:
 * - live:   a Firebase project is configured, so the Reader runs on Gemini Nano
 *           through Firebase AI Logic and the Planner runs on Gemini in the cloud.
 * - replay: no Firebase project is configured. Model outputs come from
 *           hand-authored fixtures, clearly labelled in the UI. Everything that
 *           does not need a model (provenance, policy, interpreter, Proof Mode)
 *           runs exactly as in live mode.
 */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export interface AppConfig {
  firebase: FirebaseWebConfig | null;
  recaptchaSiteKey: string | null;
  appCheckDebug: boolean;
  plannerModel: string;
  /** Tried once when the Planner model is overloaded or times out. */
  plannerFallbackModel: string;
  readerCloudModel: string;
}

export const DEFAULT_PLANNER_MODEL = 'gemini-3.8-flash';
export const DEFAULT_PLANNER_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_READER_CLOUD_MODEL = 'gemini-3.5-flash-lite';

function clean(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

export function readConfig(env: ImportMetaEnv = import.meta.env): AppConfig {
  const apiKey = clean(env.VITE_FIREBASE_API_KEY);
  const projectId = clean(env.VITE_FIREBASE_PROJECT_ID);
  const appId = clean(env.VITE_FIREBASE_APP_ID);
  const firebase =
    apiKey && projectId && appId
      ? {
          apiKey,
          projectId,
          appId,
          authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN) ?? `${projectId}.firebaseapp.com`,
          storageBucket: clean(env.VITE_FIREBASE_STORAGE_BUCKET) ?? undefined,
          messagingSenderId: clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID) ?? undefined,
        }
      : null;

  return {
    firebase,
    recaptchaSiteKey: clean(env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
    appCheckDebug: env.VITE_APPCHECK_DEBUG === 'true',
    plannerModel: clean(env.VITE_PLANNER_MODEL) ?? DEFAULT_PLANNER_MODEL,
    plannerFallbackModel: clean(env.VITE_PLANNER_FALLBACK_MODEL) ?? DEFAULT_PLANNER_FALLBACK_MODEL,
    readerCloudModel: clean(env.VITE_READER_CLOUD_MODEL) ?? DEFAULT_READER_CLOUD_MODEL,
  };
}

export type RunMode = 'live' | 'replay';

export function runMode(config: AppConfig): RunMode {
  return config.firebase ? 'live' : 'replay';
}
