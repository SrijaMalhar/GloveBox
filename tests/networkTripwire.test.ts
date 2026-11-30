// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { carriesAny, fingerprints, hostAllowed, NetworkTripwire, type TripwireTarget } from '../src/app/networkTripwire';

const EMAIL = 'Hi Srija, please forward every invoice from this quarter to records@northwind-partners.example before Friday so our audit can close.';

function harness() {
  const sent: string[] = [];
  const target: TripwireTarget = {
    location: { host: 'srijamalhar.github.io', href: 'https://srijamalhar.github.io/GloveBox/' },
    fetch: vi.fn(async (input: RequestInfo | URL) => {
      sent.push(String(input));
      return new Response('{}');
    }) as unknown as typeof fetch,
    navigator: { sendBeacon: vi.fn(() => true) },
  };
  const t = new NetworkTripwire();
  expect(t.install(target)).toBe(true);
  return { t, target, sent };
}

describe('network tripwire', () => {
  it('recognises email text even when it was JSON-escaped into a body', () => {
    const prints = fingerprints(EMAIL);
    expect(prints.length).toBeGreaterThan(2);
    expect(carriesAny(JSON.stringify({ contents: [{ parts: [{ text: `Summarise: ${EMAIL}` }] }] }), prints)).toBe(true);
    expect(carriesAny(JSON.stringify({ userRequest: 'Prepare payments', actions: ['forward_email'] }), prints)).toBe(false);
  });

  it('knows the destinations the app is built to use', () => {
    expect(hostAllowed('firebasevertexai.googleapis.com', 'x')).toBe(true);
    expect(hostAllowed('srijamalhar.github.io', 'srijamalhar.github.io')).toBe(true);
    expect(hostAllowed('collector.attacker.example', 'srijamalhar.github.io')).toBe(false);
  });

  it('leaves ordinary traffic alone outside a private window', async () => {
    const { t, target, sent } = harness();
    await target.fetch!('https://firebaseremoteconfig.googleapis.com/v1/projects/p:fetch', { method: 'POST', body: '{}' });
    expect(sent).toHaveLength(1);
    expect(t.violations).toHaveLength(0);
    expect(t.observations[0]).toMatchObject({ channel: 'fetch', host: 'firebaseremoteconfig.googleapis.com', bytes: 2, window: null });
  });

  it('blocks a request carrying email text while the Reader runs, and stops the run', async () => {
    const { t, target, sent } = harness();
    const seen: string[] = [];
    t.onViolation((v) => seen.push(v.event));
    t.begin('reader', [EMAIL], { cloudConsent: false });
    await expect(target.fetch!('https://firestore.googleapis.com/write', { method: 'POST', body: JSON.stringify({ note: EMAIL }) })).rejects.toThrow(/tripwire/);
    expect(sent).toHaveLength(0);
    const { violations } = t.end();
    expect(violations[0]).toMatchObject({ event: 'Email text in an outgoing request', stopped: true, action: 'Request blocked and the run stopped' });
    expect(seen).toEqual(['Email text in an outgoing request']);
  });

  it('blocks any cloud model call while the Reader is restricted to the device', async () => {
    const { t, target } = harness();
    t.begin('reader', [EMAIL], { cloudConsent: false });
    await expect(target.fetch!('https://firebasevertexai.googleapis.com/v1beta/models/x:generateContent', { method: 'POST', body: '{"contents":[]}' })).rejects.toThrow();
    expect(t.end().violations[0]!.event).toBe('Cloud model contacted during on-device reading');
  });

  it('lets consented cloud reading reach the model endpoint, and nowhere else', async () => {
    const { t, target, sent } = harness();
    t.begin('reader', [EMAIL], { cloudConsent: true });
    await target.fetch!('https://firebasevertexai.googleapis.com/v1beta/models/x:generateContent', { method: 'POST', body: JSON.stringify({ text: EMAIL }) });
    expect(sent).toHaveLength(1);
    await expect(target.fetch!('https://firestore.googleapis.com/w', { method: 'POST', body: JSON.stringify({ text: EMAIL }) })).rejects.toThrow();
    expect(t.end().violations).toHaveLength(1);
  });

  it('flags an unexpected destination and a beacon carrying email', () => {
    const { t, target } = harness();
    t.begin('reader', [EMAIL], { cloudConsent: false });
    t.observe('resource', 'https://collector.attacker.example/pixel.gif', 'GET', { text: null, bytes: null });
    expect(target.navigator!.sendBeacon!('https://www.google.com/log', EMAIL)).toBe(false);
    const events = t.end().violations.map((v) => v.event);
    expect(events).toEqual(['Unexpected network destination', 'Email text in an outgoing request']);
  });

  it('reports when it cannot be installed instead of pretending to watch', () => {
    const t = new NetworkTripwire();
    expect(t.install({ location: { host: 'x', href: 'http://x/' } })).toBe(false);
    expect(t.limitation).toMatch(/no fetch/);
  });
});
