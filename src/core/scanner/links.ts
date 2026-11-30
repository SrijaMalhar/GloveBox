import { registrableDomain, toUnicodeDomain } from '../provenance/domains';
import { homoglyphsIn } from '../provenance/confusables';
import { findLookalike } from '../provenance/lookalike';

/**
 * Finds links that lie about where they go. A person reads the link text; a
 * click follows the href. Like the X-ray, this is an explanation for the
 * person reading the mail, never a security boundary.
 */
export type LinkIssue =
  | 'text_mismatch'
  | 'ip_host'
  | 'punycode_host'
  | 'foreign_letters'
  | 'credentials_trick'
  | 'dangerous_scheme'
  | 'lookalike_host'
  | 'insecure';

export const LINK_ISSUE_LABEL: Record<LinkIssue, string> = {
  text_mismatch: 'Shows one address, opens another',
  ip_host: 'Goes to a bare IP address',
  punycode_host: 'Encoded international address',
  foreign_letters: 'Foreign letters in the address',
  credentials_trick: 'Real-looking name before an @',
  dangerous_scheme: 'Runs code instead of opening a page',
  lookalike_host: 'Imitates a domain you know',
  insecure: 'Not encrypted',
};

export interface LinkFinding {
  /** The text a person sees. */
  text: string;
  href: string;
  /** Host the link actually opens, in the form a person would read it. */
  host: string | null;
  /** Domain the visible text claims, if the text looks like an address. */
  claimed: string | null;
  issues: LinkIssue[];
  /** For a lookalike host, the domain it imitates. */
  imitates?: string;
}

const DOMAIN_IN_TEXT = /\b((?:[a-z0-9¡-￿](?:[a-z0-9¡-￿-]{0,61}[a-z0-9¡-￿])?\.)+[a-z¡-￿]{2,24})\b/i;

/** The domain a piece of link text claims to be, or null if it does not look like an address. */
export function claimedDomain(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (!t || /\s{2,}/.test(t) || t.split(/\s+/).length > 3) return null;
  const m = t.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').match(DOMAIN_IN_TEXT);
  if (!m) return null;
  const host = m[1]!.replace(/^www\./, '');
  // A file name is not a domain.
  if (/\.(pdf|docx?|xlsx?|png|jpe?g|zip|html?)$/.test(host)) return null;
  return host;
}

export function scanLinks(html: string, parse: (html: string) => Document, knownDomains: string[] = []): LinkFinding[] {
  const doc = parse(html);
  const findings: LinkFinding[] = [];
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const href = (a.getAttribute('href') ?? '').trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    const text = (a.textContent ?? '').replace(/\s+/g, ' ').trim();
    const issues: LinkIssue[] = [];
    let host: string | null = null;
    let imitates: string | undefined;

    const scheme = href.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
    if (scheme === 'javascript' || scheme === 'data' || scheme === 'vbscript') {
      issues.push('dangerous_scheme');
    } else {
      let url: URL | null = null;
      try {
        url = new URL(href, 'https://invalid.invalid/');
      } catch {
        url = null;
      }
      if (url && url.hostname !== 'invalid.invalid') {
        const asciiHost = url.hostname.toLowerCase();
        host = toUnicodeDomain(asciiHost);
        if (url.protocol === 'http:') issues.push('insecure');
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(asciiHost) || asciiHost.startsWith('[')) issues.push('ip_host');
        if (asciiHost.split('.').some((l) => l.startsWith('xn--'))) issues.push('punycode_host');
        if (homoglyphsIn(host).length > 0) issues.push('foreign_letters');
        // https://bank.example@evil.example/ opens evil.example.
        const authority = href.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0] ?? '';
        if (authority.includes('@') && /\./.test(authority.split('@')[0] ?? '')) issues.push('credentials_trick');
        const look = findLookalike(host, knownDomains);
        if (look) {
          issues.push('lookalike_host');
          imitates = look.target;
        }
      }
    }

    const claimed = claimedDomain(text);
    if (claimed && host && registrableDomain(toUnicodeDomain(claimed)) !== registrableDomain(host)) issues.push('text_mismatch');

    findings.push({ text: text || '(no text)', href, host, claimed, issues, ...(imitates ? { imitates } : {}) });
  }
  return findings;
}
