import type { Email } from '../src/core/email';
import type { InterpreterEnv } from '../src/core/interpreter/runtime';
import { checkDrift, type PaymentRecord } from '../src/core/provenance/bankDrift';
import { assessTrust, type TrustContext } from '../src/core/provenance/trust';
import type { ReaderPort } from '../src/core/reader/port';

export const PASS = (d: string) => `mx.google.com; dkim=pass header.d=${d}; spf=pass smtp.mailfrom=${d}; dmarc=pass (p=REJECT) header.from=${d}`;
export const FAIL = (d: string) => `mx.google.com; dkim=none; spf=fail smtp.mailfrom=${d}; dmarc=fail (p=NONE) header.from=${d}`;

export function makeEmail(id: string, from: { name: string; address: string }, html: string, opts: Partial<Email> & { auth?: string } = {}): Email {
  const domain = from.address.split('@')[1]!;
  return {
    id,
    threadId: opts.threadId ?? `t-${id}`,
    messageId: opts.messageId ?? `<${id}@${domain}>`,
    from,
    to: ['srija@glovebox.dev'],
    subject: opts.subject ?? `Subject ${id}`,
    date: opts.date ?? '2026-11-28T09:00:00Z',
    headers: [{ name: 'Authentication-Results', value: opts.auth ?? PASS(domain) }, ...(opts.headers ?? [])],
    html,
    unread: opts.unread ?? true,
  };
}

export const trustCtx: TrustContext = {
  contacts: [{ name: 'Priya Raman', address: 'priya@acmecorp.com' }],
  correspondents: ['billing@acmecorp.com'],
  knownMessageIds: [],
};

export const history: PaymentRecord[] = [
  { vendorKey: 'domain:acmecorp.com', account: '4401 2290 1187', date: '2026-09-01', verified: true, callbackPhone: '+91 80 4110 2290' },
];

const stripTags = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** A scripted Reader: returns whatever the test says, as if a model produced it. */
export function scriptedReader(script: {
  classify?: (e: Email) => string;
  extract?: (e: Email, kind: string) => Record<string, { value: string; quote: string } | null | undefined>;
  summarize?: (e: Email) => string;
}): ReaderPort {
  return {
    id: 'scripted',
    classify: async ({ email }) => ({ data: { category: script.classify?.(email) ?? 'fyi' }, source: 'fixture' }),
    extract: async ({ email }, kind) => {
      const raw = script.extract?.(email, kind) ?? {};
      return { data: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v ?? null])), source: 'fixture' };
    },
    summarize: async ({ email }) => ({ data: { summary: script.summarize?.(email) ?? '' }, source: 'fixture' }),
  };
}

export function makeEnv(inbox: Email[], reader: ReaderPort, userRequest: string, extra: Partial<InterpreterEnv> = {}): InterpreterEnv {
  const assessed = new Map(inbox.map((e) => [e.id, assessTrust(e, trustCtx)]));
  return {
    inbox,
    visibleText: (e) => stripTags(e.html),
    trust: (e) => assessed.get(e.id)!,
    reader,
    policy: {
      userRequest,
      verifiedContacts: ['priya@acmecorp.com', 'billing@acmecorp.com'],
      threadParticipants: Object.fromEntries(inbox.map((e) => [e.threadId, [e.from.address, ...e.to]])),
      drift: (payee, account) => {
        const domain = payee.label.senders[0]?.split('@')[1];
        return domain ? checkDrift(`domain:${domain}`, String(account.v), history) : null;
      },
    },
    extensions: [],
    handles: {},
    ...extra,
  };
}
