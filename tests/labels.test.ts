import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { emailLabel, isEmailDerived, joinLabels, minTier, userLabel } from '../src/core/labels';
import type { TrustTier } from '../src/core/types';
import { TRUST_RANK } from '../src/core/types';

const tiers: TrustTier[] = ['user', 'verified_contact', 'authenticated_stranger', 'unauthenticated', 'lookalike'];
const email = (id: string) => ({ id, threadId: `t-${id}`, from: { name: 'X', address: `${id}@Example.com` } });

describe('labels', () => {
  it('user labels are not email-derived', () => {
    expect(isEmailDerived(userLabel())).toBe(false);
  });

  it('email labels carry the source, thread and normalized sender', () => {
    const l = emailLabel(email('m1'), 'verified_contact');
    expect(l.sources).toEqual(['m1']);
    expect(l.threads).toEqual(['t-m1']);
    expect(l.senders).toEqual(['m1@example.com']);
  });

  it('joining takes the weakest tier and unions sources', () => {
    const a = emailLabel(email('a'), 'verified_contact');
    const b = emailLabel(email('b'), 'lookalike');
    const j = joinLabels(userLabel(), a, b);
    expect(j.tier).toBe('lookalike');
    expect(j.sources).toEqual(['a', 'b']);
    expect(j.origins).toEqual(['reader', 'user']);
  });

  it('a join is never more trusted than any of its inputs', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...tiers), { minLength: 1, maxLength: 6 }), (ts) => {
        const joined = joinLabels(...ts.map((t, i) => emailLabel(email(`m${i}`), t)));
        for (const t of ts) expect(TRUST_RANK[joined.tier]).toBeLessThanOrEqual(TRUST_RANK[t]);
      }),
    );
  });

  it('minTier is commutative', () => {
    fc.assert(
      fc.property(fc.constantFrom(...tiers), fc.constantFrom(...tiers), (a, b) => {
        expect(minTier(a, b)).toBe(minTier(b, a));
      }),
    );
  });
});
