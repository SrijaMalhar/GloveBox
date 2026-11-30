import type { Session } from './session';

export type CapabilityState = 'ready' | 'download required' | 'downloading' | 'unavailable' | 'connected' | 'not configured' | 'verified' | 'unverified' | 'failed' | 'active' | 'off';

export interface Capability {
  id: 'browser' | 'nano' | 'firebase' | 'appcheck' | 'fallback' | 'tripwire' | 'replay';
  name: string;
  state: CapabilityState;
  /** Good, attention or bad, for the lamp. Never green for something not verified. */
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  detail: string;
}

/** Chrome's major version from the user agent, or null in other browsers. */
export function chromeVersion(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): number | null {
  if (/Edg\/|OPR\//.test(ua)) return null;
  const m = /Chrome\/(\d+)/.exec(ua);
  return m ? Number(m[1]) : null;
}

/**
 * What this browser and build can actually do right now. Statuses are
 * conservative: availability is not the same as a verified run, and nothing
 * is shown as working until it has been seen working.
 */
export function detectCapabilities(session: Session, ua?: string): Capability[] {
  const chrome = chromeVersion(ua);
  const hasPromptApi = typeof globalThis !== 'undefined' && 'LanguageModel' in globalThis;
  const nano = session.deviceStatus;
  const live = session.mode === 'live';
  const verifiedReader = session.lastVerified.reader;
  const verifiedPlanner = session.lastVerified.planner;
  const ac = session.appCheck;
  const fallbackAllowed = live && session.settings.readerFallback === 'consent';

  return [
    {
      id: 'browser',
      name: 'Browser',
      state: chrome && chrome >= 139 && hasPromptApi ? 'ready' : 'unavailable',
      tone: chrome && chrome >= 139 && hasPromptApi ? 'good' : 'warn',
      detail: chrome ? `Chrome ${chrome}${hasPromptApi ? ' with the Prompt API' : '. The Prompt API is not enabled; see chrome://flags/#prompt-api-for-gemini-nano-multimodal-input'}` : 'Not desktop Chrome. On-device inference needs Chrome 139 or newer on desktop.',
    },
    {
      id: 'nano',
      name: 'Gemini Nano',
      state: nano === 'available' ? (verifiedReader?.observed === 'on_device' ? 'verified' : 'ready') : nano === 'downloadable' ? 'download required' : nano === 'downloading' ? 'downloading' : 'unavailable',
      tone: nano === 'available' ? (verifiedReader?.observed === 'on_device' ? 'good' : 'neutral') : nano === 'downloadable' || nano === 'downloading' ? 'warn' : 'bad',
      detail:
        verifiedReader?.observed === 'on_device'
          ? `A Reader call ran on this device at ${new Date(verifiedReader.at).toLocaleTimeString()}, as reported by the SDK.`
          : nano === 'available'
            ? 'Chrome reports the model ready. Not yet verified by a run in this session.'
            : nano === 'downloadable'
              ? 'Chrome can download it. Preparing it needs a click on the Status page.'
              : nano === 'downloading'
                ? 'Chrome is downloading it.'
                : nano === 'unsupported'
                  ? 'This browser has no on-device model API.'
                  : 'Chrome says this device cannot run it.',
    },
    {
      id: 'firebase',
      name: 'Firebase cloud',
      state: !live ? 'not configured' : verifiedPlanner ? 'verified' : 'connected',
      tone: !live ? 'neutral' : verifiedPlanner ? 'good' : 'neutral',
      detail: !live ? 'This build has no Firebase project, so no cloud model can be called.' : verifiedPlanner ? `The Planner ran in the cloud at ${new Date(verifiedPlanner.at).toLocaleTimeString()} (${verifiedPlanner.model}).` : `Initialized for ${session.config.firebase?.projectId}. No cloud call verified yet in this session.`,
    },
    {
      id: 'appcheck',
      name: 'App Check',
      state: ac.state === 'verified' ? 'verified' : ac.state === 'failed' ? 'failed' : ac.state === 'not configured' ? 'not configured' : 'unverified',
      tone: ac.state === 'verified' ? 'good' : ac.state === 'failed' ? 'bad' : 'neutral',
      detail: ac.state === 'verified' ? 'A token was issued to this browser.' : ac.state === 'failed' ? `Token request failed: ${ac.error ?? 'unknown error'}` : ac.state === 'not configured' ? 'No App Check provider in this build.' : 'Checking.',
    },
    {
      id: 'fallback',
      name: 'Cloud fallback',
      state: !fallbackAllowed ? 'off' : session.cloudReaderConsent ? 'active' : 'off',
      tone: 'neutral',
      detail: !live ? 'Not available in replay mode.' : !fallbackAllowed ? 'Disabled by Remote Config.' : session.cloudReaderConsent ? 'You allowed the cloud Reader if Gemini Nano cannot run.' : 'Available, but only after you consent on the Status page.',
    },
    {
      id: 'tripwire',
      name: 'Network tripwire',
      state: session.tripwire.installed ? 'active' : 'unavailable',
      tone: session.tripwire.installed ? 'good' : 'bad',
      detail: session.tripwire.installed ? 'Watching fetch, XHR, beacons and resource loads.' : (session.tripwire.limitation ?? 'Not installed.'),
    },
    {
      id: 'replay',
      name: 'Replay mode',
      state: live ? 'off' : 'active',
      tone: live ? 'neutral' : 'warn',
      detail: live ? 'Off. Results come from real models where they ran.' : 'On. Model outputs are recorded, and every run is labelled as replay.',
    },
  ];
}
