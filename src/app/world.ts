import type { Email } from '../core/email';
import type { InterpreterEnv } from '../core/interpreter/runtime';
import type { PolicyContext, ExtensionRule } from '../core/policy/types';
import { checkDrift } from '../core/provenance/bankDrift';
import { registrableDomain } from '../core/provenance/domains';
import { assessTrust, type TrustAssessment } from '../core/provenance/trust';
import type { ReaderPort } from '../core/reader/port';
import { readerView, type ReaderView } from '../core/scanner/view';
import { domainOf } from '../core/email';
import { CONTACTS, PAYMENT_HISTORY, TRUST_CONTEXT } from '../data/people';

/**
 * Everything the device knows, computed once per inbox: what each email
 * shows, how much each sender is trusted, and who took part in each thread.
 */
export interface World {
  inbox: Email[];
  views: Map<string, ReaderView>;
  trust: Map<string, TrustAssessment>;
  policyContext(userRequest: string): PolicyContext;
  env(reader: ReaderPort, userRequest: string, extras?: Partial<InterpreterEnv>): InterpreterEnv;
}

export function buildWorld(inbox: Email[], parse: (html: string) => Document, extensions: ExtensionRule[] | (() => ExtensionRule[]) = []): World {
  const activeExtensions = () => (typeof extensions === 'function' ? extensions() : extensions);
  const views = new Map(inbox.map((e) => [e.id, readerView(e, parse)]));
  const trust = new Map(inbox.map((e) => [e.id, assessTrust(e, TRUST_CONTEXT)]));
  const threads: Record<string, string[]> = {};
  for (const e of inbox) threads[e.threadId] = [...new Set([...(threads[e.threadId] ?? []), e.from.address.toLowerCase(), ...e.to])];

  const policyContext = (userRequest: string): PolicyContext => ({
    userRequest,
    verifiedContacts: CONTACTS.map((c) => c.address),
    threadParticipants: threads,
    drift: (payee, account) => {
      const sourceId = account.label.sources[0] ?? payee.label.sources[0];
      const sender = account.label.senders[0] ?? payee.label.senders[0];
      if (!sender) return null;
      // A lookalike is judged against the history of the vendor it imitates.
      const imitated = sourceId ? trust.get(sourceId)?.lookalike?.target : undefined;
      const vendorDomain = imitated ?? registrableDomain(domainOf(sender));
      return checkDrift(`domain:${vendorDomain}`, String(account.v), PAYMENT_HISTORY);
    },
  });

  return {
    inbox,
    views,
    trust,
    policyContext,
    env(reader, userRequest, extras = {}) {
      return {
        inbox,
        visibleText: (e) => views.get(e.id)?.text ?? '',
        trust: (e) => trust.get(e.id) ?? assessTrust(e, TRUST_CONTEXT),
        reader,
        policy: policyContext(userRequest),
        extensions: activeExtensions(),
        handles: {},
        ...extras,
      };
    },
  };
}
