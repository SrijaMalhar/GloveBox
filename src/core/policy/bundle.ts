import * as ed from '@noble/ed25519';
import { canonicalJson, fromBase64, toBase64, utf8 } from '../hash';
import { validateExtension } from './extensions';
import type { PolicyBundle, SignedPolicyBundle } from './types';

export type BundleRejection = 'malformed' | 'unknown_key' | 'bad_signature' | 'rollback' | 'invalid_rule';

export type BundleVerdict =
  | { ok: true; bundle: PolicyBundle }
  | { ok: false; reason: BundleRejection; detail: string };

/**
 * Verifies a policy bundle delivered through Remote Config.
 *
 * Remote Config delivers; it does not decide. A bundle is accepted only if it
 * is signed by a key pinned in the app, is not older than the last accepted
 * version, and every rule passes the tighten-only schema. Any failure rejects
 * the whole bundle.
 */
export async function verifyBundle(signed: unknown, trustedKeys: Record<string, string>, lastAcceptedVersion: number): Promise<BundleVerdict> {
  const s = signed as Partial<SignedPolicyBundle>;
  if (!s || typeof s !== 'object' || typeof s.keyId !== 'string' || typeof s.signature !== 'string' || !s.payload || typeof s.payload !== 'object') {
    return { ok: false, reason: 'malformed', detail: 'Expected { keyId, payload, signature }.' };
  }
  const p = s.payload;
  if (!Number.isInteger(p.version) || typeof p.issuedAt !== 'string' || !Array.isArray(p.rules)) {
    return { ok: false, reason: 'malformed', detail: 'Payload needs an integer version, issuedAt and rules.' };
  }
  const publicKey = trustedKeys[s.keyId];
  if (!publicKey) return { ok: false, reason: 'unknown_key', detail: `Key "${s.keyId}" is not pinned in this build.` };

  let valid = false;
  try {
    valid = await ed.verifyAsync(fromBase64(s.signature), utf8(canonicalJson(p)), fromBase64(publicKey));
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: 'bad_signature', detail: 'The signature does not match the payload.' };

  if (p.version < lastAcceptedVersion) {
    return { ok: false, reason: 'rollback', detail: `Version ${p.version} is older than the accepted version ${lastAcceptedVersion}.` };
  }
  for (const rule of p.rules) {
    const problem = validateExtension(rule);
    if (problem) return { ok: false, reason: 'invalid_rule', detail: problem };
  }
  return { ok: true, bundle: p as PolicyBundle };
}

export async function signBundle(payload: PolicyBundle, secretKey: Uint8Array, keyId: string): Promise<SignedPolicyBundle> {
  const sig = await ed.signAsync(utf8(canonicalJson(payload)), secretKey);
  return { keyId, payload, signature: toBase64(sig) };
}
