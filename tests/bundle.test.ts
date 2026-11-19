import { describe, expect, it } from 'vitest';
import * as ed from '@noble/ed25519';
import { signBundle, verifyBundle } from '../src/core/policy/bundle';
import { PolicyStore, type KeyValueStore } from '../src/core/policy/store';
import type { PolicyBundle } from '../src/core/policy/types';
import { toBase64 } from '../src/core/hash';

const payload = (version: number, extra: Partial<PolicyBundle> = {}): PolicyBundle => ({
  version,
  issuedAt: '2026-11-29T00:00:00Z',
  rules: [{ id: 'P1', title: 'Block invoices to free-mail', actions: ['forward'], when: { recipientDomainIn: ['gmail.com'] }, decision: 'block', reason: 'Invoices stay inside the company.' }],
  ...extra,
});

async function keys() {
  const { secretKey, publicKey } = await ed.keygenAsync();
  return { secretKey, pub: toBase64(publicKey) };
}

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (k) => data.get(k) ?? null, set: (k, v) => void data.set(k, v) };
}

describe('verifyBundle', () => {
  it('accepts a bundle signed by a pinned key', async () => {
    const k = await keys();
    const signed = await signBundle(payload(2), k.secretKey, 'prod');
    expect((await verifyBundle(signed, { prod: k.pub }, 1)).ok).toBe(true);
  });

  it('rejects a bundle whose payload was edited after signing', async () => {
    const k = await keys();
    const signed = await signBundle(payload(2), k.secretKey, 'prod');
    signed.payload.rules[0]!.decision = 'ask';
    expect(await verifyBundle(signed, { prod: k.pub }, 1)).toMatchObject({ ok: false, reason: 'bad_signature' });
  });

  it('rejects bundles signed by a key the app does not pin', async () => {
    const real = await keys();
    const attacker = await keys();
    const signed = await signBundle(payload(2), attacker.secretKey, 'prod');
    expect(await verifyBundle(signed, { prod: real.pub }, 1)).toMatchObject({ ok: false, reason: 'bad_signature' });
    expect(await verifyBundle({ ...signed, keyId: 'other' }, { prod: real.pub }, 1)).toMatchObject({ ok: false, reason: 'unknown_key' });
  });

  it('rejects rollback to an older version', async () => {
    const k = await keys();
    const signed = await signBundle(payload(3), k.secretKey, 'prod');
    expect(await verifyBundle(signed, { prod: k.pub }, 4)).toMatchObject({ ok: false, reason: 'rollback' });
  });

  it('rejects a correctly signed bundle that tries to allow', async () => {
    const k = await keys();
    const loosen = payload(5, { rules: [{ id: 'P2', title: 'Trust everyone', actions: ['send_email'], decision: 'allow' as never, reason: 'x' }] });
    const signed = await signBundle(loosen, k.secretKey, 'prod');
    expect(await verifyBundle(signed, { prod: k.pub }, 1)).toMatchObject({ ok: false, reason: 'invalid_rule' });
  });

  it('rejects malformed input', async () => {
    expect(await verifyBundle('{}', {}, 0)).toMatchObject({ ok: false, reason: 'malformed' });
  });
});

describe('PolicyStore', () => {
  it('starts in core-only mode and adopts a valid bundle', async () => {
    const k = await keys();
    const store = new PolicyStore({ prod: k.pub }, memoryStore());
    await store.restore();
    expect(store.current.mode).toBe('core_only');
    expect(await store.offer(await signBundle(payload(1), k.secretKey, 'prod'))).toBe(true);
    expect(store.current).toMatchObject({ mode: 'bundle', version: 1 });
  });

  it('keeps the last valid bundle when a bad one arrives', async () => {
    const k = await keys();
    const store = new PolicyStore({ prod: k.pub }, memoryStore());
    await store.offer(await signBundle(payload(2), k.secretKey, 'prod'));
    expect(await store.offer({ keyId: 'prod', payload: payload(9), signature: 'AAAA' })).toBe(false);
    expect(store.current.version).toBe(2);
    expect(store.events.at(-1)).toMatchObject({ type: 'rejected', reason: 'bad_signature' });
  });

  it('re-verifies the stored bundle on restore instead of trusting storage', async () => {
    const k = await keys();
    const storage = memoryStore();
    const first = new PolicyStore({ prod: k.pub }, storage);
    await first.offer(await signBundle(payload(2), k.secretKey, 'prod'));
    const tampered = JSON.parse(storage.data.get('glovebox.policy.accepted')!);
    tampered.payload.rules = [];
    storage.data.set('glovebox.policy.accepted', JSON.stringify(tampered));
    const second = new PolicyStore({ prod: k.pub }, storage);
    await second.restore();
    expect(second.current.mode).toBe('core_only');
  });
});
