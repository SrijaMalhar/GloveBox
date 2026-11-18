/** An email as Glovebox sees it. All content fields are untrusted input. */
export interface EmailAddress {
  name: string;
  address: string;
}

export interface EmailHeader {
  name: string;
  value: string;
}

export interface Email {
  id: string;
  threadId: string;
  /** RFC 5322 Message-ID, used for thread continuity checks. */
  messageId: string;
  from: EmailAddress;
  to: string[];
  subject: string;
  /** ISO-8601 timestamp. */
  date: string;
  headers: EmailHeader[];
  /** Raw HTML body exactly as delivered. Never rendered with scripts. */
  html: string;
  unread: boolean;
}

export function headerValues(email: Pick<Email, 'headers'>, name: string): string[] {
  const wanted = name.toLowerCase();
  return email.headers.filter((h) => h.name.toLowerCase() === wanted).map((h) => h.value);
}

export function firstHeader(email: Pick<Email, 'headers'>, name: string): string | null {
  return headerValues(email, name)[0] ?? null;
}

export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

export function domainOf(address: string): string {
  const at = address.lastIndexOf('@');
  return at === -1 ? '' : normalizeAddress(address.slice(at + 1)).replace(/\.$/, '');
}
