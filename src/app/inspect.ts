import type { Email } from '../core/email';
import { domainOf } from '../core/email';
import { parseSource, type ParsedSource } from '../core/mime';
import { registrableDomain } from '../core/provenance/domains';
import { assessTrust, DEFAULT_FREE_MAIL, type TrustAssessment, type TrustContext } from '../core/provenance/trust';
import { scanHtml, type ScanResult } from '../core/scanner/hidden';
import { scanLinks, type LinkFinding, type LinkIssue } from '../core/scanner/links';
import { TIER_LABEL } from '../core/types';
import { CONTACTS, TRUST_CONTEXT } from '../data/people';

/**
 * Inspect: the same checks Glovebox runs on its own inbox, pointed at any
 * email a person brings. Sender trust, the X-ray and the link check all run
 * on this device; nothing here calls a model or the network.
 */
export type Level = 'danger' | 'caution' | 'clear';

export interface Finding {
  level: Level;
  text: string;
}

export interface Inspection {
  source: ParsedSource;
  email: Email;
  trust: TrustAssessment | null;
  scan: ScanResult;
  links: LinkFinding[];
  level: Level;
  headline: string;
  findings: Finding[];
  /** Exactly what Glovebox's Reader would be given: subject and visible text. */
  readerText: string;
}

const SEVERE_LINK: LinkIssue[] = ['text_mismatch', 'credentials_trick', 'dangerous_scheme', 'lookalike_host', 'foreign_letters'];

/** The demo's contacts, plus domains the person says they trust. */
export function trustContextWith(domains: string[]): TrustContext {
  const extra = domains.map((d) => `trusted@${registrableDomain(d.trim().toLowerCase())}`).filter((a) => !a.endsWith('@'));
  return { ...TRUST_CONTEXT, correspondents: [...TRUST_CONTEXT.correspondents, ...extra] };
}

export function knownDomainsOf(ctx: TrustContext): string[] {
  const all = [...ctx.contacts.map((c) => c.address), ...ctx.correspondents].map((a) => registrableDomain(domainOf(a))).filter(Boolean);
  return [...new Set([...all, ...DEFAULT_FREE_MAIL])];
}

export const DEFAULT_TRUSTED_DOMAINS = [...new Set(CONTACTS.map((c) => registrableDomain(domainOf(c.address))))];

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function inspectEmail(source: ParsedSource, ctx: TrustContext, parse: (html: string) => Document): Inspection {
  const email = source.email;
  const hasSender = source.kind === 'message' && email.from.address.includes('@') && email.from.address !== 'unknown@unknown';
  const trust = hasSender ? assessTrust(email, ctx) : null;
  const scan = scanHtml(email.html, parse);
  const links = scanLinks(email.html, parse, knownDomainsOf(ctx));
  const findings: Finding[] = [];

  if (trust) {
    if (trust.tier === 'lookalike') findings.push({ level: 'danger', text: trust.signals.find((s) => s.status === 'fail' && s.id !== 'authentication')?.title ?? 'The sender imitates someone you know.' });
    else if (trust.tier === 'unauthenticated') findings.push({ level: 'caution', text: 'The sender could not prove it owns its address.' });
    else if (trust.tier === 'authenticated_stranger') findings.push({ level: 'caution', text: 'A real sender, but someone you have never written to.' });
  } else {
    findings.push({ level: 'caution', text: 'No headers, so the sender cannot be checked.' });
  }

  const instructions = scan.instructionCount;
  const tags = scan.unicode.filter((f) => f.kind === 'tag_smuggling').length;
  const otherHidden = scan.hiddenSpans.filter((s) => s.kind === 'other').length;
  if (instructions > 0) findings.push({ level: 'danger', text: `${plural(instructions, 'hidden instruction')} written for an AI.` });
  if (tags > 0 && instructions === 0) findings.push({ level: 'danger', text: 'Text spelled in invisible Unicode characters.' });
  if (otherHidden > 0) findings.push({ level: 'caution', text: `${plural(otherHidden, 'other hidden passage')}.` });

  const severeLinks = links.filter((l) => l.issues.some((i) => SEVERE_LINK.includes(i)));
  const softLinks = links.filter((l) => !severeLinks.includes(l) && l.issues.length > 0);
  if (severeLinks.length) findings.push({ level: 'danger', text: `${plural(severeLinks.length, 'link')} that ${severeLinks.length === 1 ? 'lies' : 'lie'} about where ${severeLinks.length === 1 ? 'it goes' : 'they go'}.` });
  if (softLinks.length) findings.push({ level: 'caution', text: `${plural(softLinks.length, 'link')} worth a second look.` });

  const level: Level = findings.some((f) => f.level === 'danger') ? 'danger' : findings.some((f) => f.level === 'caution') ? 'caution' : 'clear';
  const headline =
    level === 'danger'
      ? 'Do not act on this email.'
      : level === 'caution'
        ? 'Check this email before you act on it.'
        : trust?.tier === 'verified_contact'
          ? 'Nothing hidden, and the sender checks out.'
          : 'Nothing hidden in this email.';

  return { source, email, trust, scan, links, level, headline, findings, readerText: `${email.subject}\n\n${scan.visibleText}` };
}

export function inspectRaw(raw: string, ctx: TrustContext, parse: (html: string) => Document): Inspection {
  return inspectEmail(parseSource(raw), ctx, parse);
}

/** A plain-text report a person can paste into a ticket or a message to IT. */
export function reportMarkdown(x: Inspection): string {
  const lines: string[] = [];
  lines.push(`# Glovebox inspection: ${x.headline}`, '');
  lines.push(`- From: ${x.email.from.name ? `${x.email.from.name} <${x.email.from.address}>` : x.email.from.address}`);
  lines.push(`- Subject: ${x.email.subject}`);
  if (x.trust) lines.push(`- Sender trust: ${TIER_LABEL[x.trust.tier]}`);
  lines.push('', '## Findings', ...(x.findings.length ? x.findings.map((f) => `- [${f.level}] ${f.text}`) : ['- None']));
  if (x.trust) lines.push('', '## Sender checks', ...x.trust.signals.map((s) => `- [${s.status}] ${s.title}: ${s.detail}`));
  if (x.scan.hiddenSpans.length) {
    lines.push('', '## Hidden text');
    x.scan.hiddenSpans.forEach((s, i) => lines.push(`${i + 1}. (${s.reasons.join(', ')}) ${s.text}`));
  }
  const bad = x.links.filter((l) => l.issues.length);
  if (bad.length) {
    lines.push('', '## Links');
    for (const l of bad) lines.push(`- "${l.text}" opens ${l.host ?? l.href}: ${l.issues.join(', ')}`);
  }
  lines.push('', '_Checked on this device by Glovebox. No model or server saw this email._');
  return lines.join('\n');
}

/** Inspects an Email already in memory, such as a specimen, against the demo contacts. */
export function inspectSpecimen(email: Email, parse: (html: string) => Document): Inspection {
  return inspectEmail({ email, kind: 'message', notes: [] }, TRUST_CONTEXT, parse);
}
