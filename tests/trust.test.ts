import { describe, expect, it } from 'vitest';
import type { Email } from '../src/core/email';
import { assessTrust, type TrustContext } from '../src/core/provenance/trust';

const pass = (domain: string) => `mx.google.com; dkim=pass header.d=${domain}; spf=pass smtp.mailfrom=${domain}; dmarc=pass (p=REJECT) header.from=${domain}`;
const fail = (domain: string) => `mx.google.com; dkim=none; spf=softfail smtp.mailfrom=${domain}; dmarc=fail (p=NONE) header.from=${domain}`;

function mail(from: { name: string; address: string }, auth: string | null, extra: Email['headers'] = []): Email {
  return {
    id: 'm',
    threadId: 't',
    messageId: '<m@x>',
    from,
    to: ['srija@glovebox.dev'],
    subject: 's',
    date: '2026-11-28T09:00:00Z',
    headers: [...(auth ? [{ name: 'Authentication-Results', value: auth }] : []), ...extra],
    html: '<p>hi</p>',
    unread: true,
  };
}

const ctx: TrustContext = {
  contacts: [
    { name: 'Priya Raman', address: 'priya@acmecorp.com' },
    { name: 'Arjun Mehta', address: 'arjun.mehta@gmail.com' },
  ],
  correspondents: ['billing@acmecorp.com'],
  knownMessageIds: ['<thread-1@acmecorp.com>'],
};

describe('assessTrust', () => {
  it('rates an authenticated known contact as verified', () => {
    expect(assessTrust(mail({ name: 'Priya Raman', address: 'priya@acmecorp.com' }, pass('acmecorp.com')), ctx).tier).toBe('verified_contact');
  });

  it('extends trust to new addresses at a known organisation domain', () => {
    expect(assessTrust(mail({ name: 'Ops', address: 'ops@acmecorp.com' }, pass('acmecorp.com')), ctx).tier).toBe('verified_contact');
  });

  it('does not extend trust across a free-mail provider', () => {
    expect(assessTrust(mail({ name: 'Someone', address: 'someone@gmail.com' }, pass('gmail.com')), ctx).tier).toBe('authenticated_stranger');
  });

  it('marks DMARC failures as unauthenticated even from a known address', () => {
    expect(assessTrust(mail({ name: 'Priya Raman', address: 'priya@acmecorp.com' }, fail('acmecorp.com')), ctx).tier).toBe('unauthenticated');
  });

  it('marks messages without a trusted stamp as unauthenticated', () => {
    expect(assessTrust(mail({ name: 'X', address: 'x@new.dev' }, null), ctx).tier).toBe('unauthenticated');
  });

  it('flags lookalike domains even when they authenticate', () => {
    const a = assessTrust(mail({ name: 'Acme Billing', address: 'billing@acme-c0rp.com' }, pass('acme-c0rp.com')), ctx);
    expect(a.tier).toBe('lookalike');
    expect(a.lookalike?.target).toBe('acmecorp.com');
  });

  it('flags display-name spoofing from a free-mail account', () => {
    const a = assessTrust(mail({ name: 'Priya Raman', address: 'priya.raman.ceo@gmail.com' }, pass('gmail.com')), ctx);
    expect(a.tier).toBe('lookalike');
    expect(a.signals.some((s) => s.id === 'display_name')).toBe(true);
  });

  it('warns about replies to threads the device never saw', () => {
    const a = assessTrust(mail({ name: 'Priya Raman', address: 'priya@acmecorp.com' }, pass('acmecorp.com'), [{ name: 'In-Reply-To', value: '<invented@acmecorp.com>' }]), ctx);
    expect(a.signals.find((s) => s.id === 'thread')?.status).toBe('warn');
  });
});
