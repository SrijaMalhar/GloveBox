import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import type { AppConfig } from '../config/env';

export type AppCheckMode = 'recaptcha_enterprise' | 'debug_token' | 'not_configured';

export interface FirebaseHandles {
  app: FirebaseApp;
  appCheck: AppCheck | null;
  appCheckMode: AppCheckMode;
}

declare global {
  // eslint-disable-next-line no-var
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

let handles: FirebaseHandles | null | undefined;

/**
 * Initializes Firebase once. Firebase AI Logic enforces App Check, so App
 * Check is set up before any model is created. In local development a debug
 * token can stand in for reCAPTCHA Enterprise; it must be registered in the
 * console and is never shipped in a production build.
 */
export function initFirebase(config: AppConfig): FirebaseHandles | null {
  if (handles !== undefined) return handles;
  if (!config.firebase) {
    handles = null;
    return handles;
  }
  const app = initializeApp(config.firebase);
  let appCheck: AppCheck | null = null;
  let appCheckMode: AppCheckMode = 'not_configured';

  if (config.appCheckDebug && import.meta.env.DEV) {
    globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    appCheckMode = 'debug_token';
  }
  const siteKey = config.recaptchaSiteKey ?? (appCheckMode === 'debug_token' ? 'debug-token-only' : null);
  if (siteKey) {
    appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
    if (appCheckMode !== 'debug_token') appCheckMode = 'recaptcha_enterprise';
  }
  handles = { app, appCheck, appCheckMode };
  return handles;
}
