// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { chromeVersion, detectCapabilities } from '../src/app/capabilities';
import { Session } from '../src/app/session';

let session: Session;
beforeAll(async () => {
  session = await Session.create();
});

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15';
const EDGE = `${CHROME} Edg/141.0.0.0`;

describe('capability detection', () => {
  it('reads Chrome versions and nothing else', () => {
    expect(chromeVersion(CHROME)).toBe(141);
    expect(chromeVersion(SAFARI)).toBeNull();
    expect(chromeVersion(EDGE)).toBeNull();
  });

  it('reports a replay build truthfully and shows nothing unverified as good', () => {
    const caps = Object.fromEntries(detectCapabilities(session, SAFARI).map((c) => [c.id, c]));
    expect(caps.replay).toMatchObject({ state: 'active', tone: 'warn' });
    expect(caps.firebase).toMatchObject({ state: 'not configured' });
    expect(caps.appcheck).toMatchObject({ state: 'not configured' });
    expect(caps.nano!.state).toBe('unavailable');
    expect(caps.browser!.state).toBe('unavailable');
    expect(caps.tripwire).toMatchObject({ state: 'active', tone: 'good' });
    for (const c of Object.values(caps)) if (c.tone === 'good') expect(['verified', 'active']).toContain(c.state);
  });

  it('only calls Gemini Nano verified after a Reader call really ran on the device', () => {
    const was = session.deviceStatus;
    session.deviceStatus = 'available';
    try {
      expect(detectCapabilities(session, CHROME).find((c) => c.id === 'nano')).toMatchObject({ state: 'ready', tone: 'neutral' });
      session.lastVerified.reader = { at: new Date().toISOString(), observed: 'on_device', model: 'gemini-nano' };
      expect(detectCapabilities(session, CHROME).find((c) => c.id === 'nano')).toMatchObject({ state: 'verified', tone: 'good' });
    } finally {
      session.deviceStatus = was;
      session.lastVerified.reader = null;
    }
  });
});
