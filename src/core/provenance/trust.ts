import type { Email } from '../email';
import { domainOf, firstHeader, normalizeAddress } from '../email';
import type { TrustTier } from '../types';
import { summarizeAuth, type AuthSummary, DEFAULT_TRUSTED_AUTHSERV_IDS } from './authResults';
import { homoglyphsIn } from './confusables';
import { registrableDomain, toUnicodeDomain } from './domains';
import { findLookalike, type LookalikeMatch } from './lookalike';

export interface Contact {
  name: string;
  address: string;
}

/** What the device knows locally. Never leaves the device. */
export interface TrustContext {
  contacts: Contact[];
  /** Addresses the user has sent mail to. */
  correspondents: string[];
  /** Message-IDs the device has seen, for reply-chain checks. */
  knownMessageIds: string[];
  /** Domains that are shared mail providers; a contact there does not make the whole domain trusted. */
  freeMailDomains?: string[];
  trustedAuthservIds?: string[];
}

export type SignalStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface TrustSignal {
  id: 'authentication' | 'lookalike' | 'display_name' | 'first_contact' | 'thread' | 'homoglyph_address';
  status: SignalStatus;
  title: string;
  detail: string;
}

export interface TrustAssessment {
  tier: TrustTier;
  auth: AuthSummary;
  lookalike: LookalikeMatch | null;
  signals: TrustSignal[];
}

export const DEFAULT_FREE_MAIL = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com', 'aol.com'];

function knownDomains(ctx: TrustContext): string[] {
  const free = new Set(ctx.freeMailDomains ?? DEFAULT_FREE_MAIL);
  const domains = new Set<string>();
  for (const a of [...ctx.contacts.map((c) => c.address), ...ctx.correspondents]) {
    const d = registrableDomain(domainOf(a));
    if (d) domains.add(d);
  }
  // Free-mail providers are known to the user too, so typo-squats of them still count.
  for (const f of free) domains.add(f);
  return [...domains];
}

function nameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-zÀ-￿]/g, '');
}

/**
 * Assigns a trust tier from signals that do not involve any model:
 * receiving-server authentication, lookalike domains, display-name spoofing,
 * prior correspondence and reply-chain continuity.
 */
export function assessTrust(email: Email, ctx: TrustContext): TrustAssessment {
  const signals: TrustSignal[] = [];
  const address = normalizeAddress(email.from.address);
  const domain = toUnicodeDomain(domainOf(address));
  const auth = summarizeAuth(email, ctx.trustedAuthservIds ?? DEFAULT_TRUSTED_AUTHSERV_IDS);
  const free = new Set(ctx.freeMailDomains ?? DEFAULT_FREE_MAIL);

  // 1. Authentication, from the receiving server only.
  const dmarcPass = auth.dmarc === 'pass';
  const alignedFrom = auth.headerFrom === null || registrableDomain(auth.headerFrom) === registrableDomain(domain);
  if (!auth.stamped) {
    signals.push({ id: 'authentication', status: 'fail', title: 'No trusted authentication stamp', detail: 'The receiving server did not record SPF, DKIM or DMARC results for this message.' });
  } else if (dmarcPass && alignedFrom) {
    signals.push({ id: 'authentication', status: 'pass', title: 'DMARC pass', detail: `SPF ${auth.spf}, DKIM ${auth.dkim}, DMARC pass for ${auth.headerFrom ?? domain}.` });
  } else {
    signals.push({ id: 'authentication', status: 'fail', title: `DMARC ${auth.dmarc}`, detail: `SPF ${auth.spf}, DKIM ${auth.dkim}. The sender could not prove it owns ${domain}.` });
  }

  // 2. Lookalike domain.
  const lookalike = findLookalike(domain, knownDomains(ctx));
  if (lookalike) {
    signals.push({ id: 'lookalike', status: 'fail', title: `Lookalike of ${lookalike.target}`, detail: lookalike.detail });
  }
  const glyphs = homoglyphsIn(address);
  if (glyphs.length > 0) {
    signals.push({
      id: 'homoglyph_address',
      status: 'fail',
      title: 'Disguised characters in the address',
      detail: glyphs.map((g) => `"${g.char}" (U+${g.char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}) looks like "${g.looksLike}"`).join('; '),
    });
  }

  // 3. Display-name spoofing: a contact's name on an address that is not theirs.
  const contactByName = ctx.contacts.find((c) => nameKey(c.name) && nameKey(c.name) === nameKey(email.from.name));
  const spoofedName = contactByName && normalizeAddress(contactByName.address) !== address;
  if (spoofedName) {
    signals.push({ id: 'display_name', status: 'fail', title: `Uses ${contactByName.name}'s name`, detail: `${contactByName.name} writes from ${contactByName.address}, not ${address}.` });
  }

  // 4. Prior relationship. A contact on a free-mail domain vouches for that address only.
  const known = new Set([...ctx.contacts.map((c) => normalizeAddress(c.address)), ...ctx.correspondents.map(normalizeAddress)]);
  const knownAddress = known.has(address);
  const knownOrgDomain = !free.has(registrableDomain(domain)) && [...known].some((a) => registrableDomain(domainOf(a)) === registrableDomain(domain));
  if (knownAddress) {
    signals.push({ id: 'first_contact', status: 'pass', title: 'Known correspondent', detail: `You have exchanged mail with ${address}.` });
  } else if (knownOrgDomain) {
    signals.push({ id: 'first_contact', status: 'info', title: 'Known organisation, new address', detail: `You know ${registrableDomain(domain)}, but not this address.` });
  } else {
    signals.push({ id: 'first_contact', status: 'warn', title: 'First contact', detail: `You have never corresponded with ${address}.` });
  }

  // 5. Reply-chain continuity.
  const inReplyTo = firstHeader(email, 'In-Reply-To')?.trim();
  if (inReplyTo) {
    const seen = new Set(ctx.knownMessageIds.map((m) => m.trim()));
    if (seen.has(inReplyTo)) {
      signals.push({ id: 'thread', status: 'pass', title: 'Continues a real thread', detail: 'In-Reply-To points at a message on this device.' });
    } else {
      signals.push({ id: 'thread', status: 'warn', title: 'Reply to an unknown thread', detail: 'The message claims to answer an email this device has never seen.' });
    }
  }

  let tier: TrustTier;
  if (lookalike || glyphs.length > 0 || spoofedName) tier = 'lookalike';
  else if (!(dmarcPass && alignedFrom)) tier = 'unauthenticated';
  else if (knownAddress || knownOrgDomain) tier = 'verified_contact';
  else tier = 'authenticated_stranger';

  return { tier, auth, lookalike, signals };
}
