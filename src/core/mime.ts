import type { Email, EmailAddress, EmailHeader } from './email';

/**
 * Turns whatever a person pastes or drops into an Email: a raw RFC 5322
 * message (a .eml file, or "Show original" in Gmail), a bare HTML body, or
 * plain text. Small on purpose: headers, multipart bodies, base64,
 * quoted-printable and RFC 2047 encoded words. Everything it returns is
 * untrusted input and goes through the same scanners as the demo inbox.
 */
export type SourceKind = 'message' | 'html' | 'text';

export interface ParsedSource {
  email: Email;
  kind: SourceKind;
  /** What could not be read, in plain words. */
  notes: string[];
}

interface Part {
  headers: EmailHeader[];
  body: string;
}

const HEADER_LINE = /^[!-9;-~]+:/;

function splitHeadersBody(raw: string): Part {
  const text = raw.replace(/\r\n?/g, '\n');
  const blank = text.search(/\n\n/);
  const head = blank === -1 ? text : text.slice(0, blank);
  const body = blank === -1 ? '' : text.slice(blank + 2);
  const headers: EmailHeader[] = [];
  for (const line of head.split('\n')) {
    if (/^[ \t]/.test(line) && headers.length) {
      headers[headers.length - 1]!.value += ` ${line.trim()}`;
    } else if (HEADER_LINE.test(line)) {
      const i = line.indexOf(':');
      headers.push({ name: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
    }
  }
  return { headers, body };
}

function header(headers: EmailHeader[], name: string): string | null {
  const n = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === n)?.value ?? null;
}

/** Parameters of a structured header, e.g. boundary and charset in Content-Type. */
function param(value: string | null, key: string): string | null {
  if (!value) return null;
  const m = value.match(new RegExp(`;\\s*${key}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? null) : null;
}

function bytesFromBinaryString(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function decodeBytes(bytes: Uint8Array, charset: string | null): string {
  const label = (charset ?? 'utf-8').toLowerCase().replace(/^"|"$/g, '');
  try {
    return new TextDecoder(label === 'us-ascii' ? 'utf-8' : label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function base64ToBinary(b64: string): string {
  const clean = b64.replace(/[^A-Za-z0-9+/=_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
  try {
    return atob(clean);
  } catch {
    return '';
  }
}

function quotedPrintableToBinary(qp: string): string {
  return qp.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function decodeBody(part: Part): string {
  const cte = (header(part.headers, 'Content-Transfer-Encoding') ?? '').toLowerCase().trim();
  const charset = param(header(part.headers, 'Content-Type'), 'charset');
  if (cte === 'base64') return decodeBytes(bytesFromBinaryString(base64ToBinary(part.body)), charset);
  if (cte === 'quoted-printable') return decodeBytes(bytesFromBinaryString(quotedPrintableToBinary(part.body)), charset);
  // 7bit, 8bit and binary: the text is already as it was sent.
  return part.body;
}

/** RFC 2047 encoded words, e.g. =?UTF-8?B?...?= in a subject or a display name. */
export function decodeEncodedWords(value: string): string {
  return value
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset: string, enc: string, data: string) => {
      const binary = enc.toUpperCase() === 'B' ? base64ToBinary(data) : quotedPrintableToBinary(data.replace(/_/g, ' '));
      return decodeBytes(bytesFromBinaryString(binary), charset.split('*')[0] ?? 'utf-8');
    });
}

export function parseAddress(value: string): EmailAddress {
  const v = decodeEncodedWords(value).trim();
  const angle = v.match(/^(.*?)<\s*([^>]+?)\s*>\s*$/);
  if (angle) return { name: angle[1]!.trim().replace(/^"|"$/g, '').trim(), address: angle[2]!.trim() };
  const bare = v.match(/[^\s<>"]+@[^\s<>"]+/);
  return { name: '', address: bare ? bare[0] : v };
}

/** Picks the body a mail client would show: HTML if there is any, otherwise plain text. */
function bestBody(part: Part, notes: string[], depth = 0): { html: string; kind: 'html' | 'text' } | null {
  const ctype = (header(part.headers, 'Content-Type') ?? 'text/plain').toLowerCase();
  if (ctype.startsWith('multipart/') && depth < 8) {
    const boundary = param(header(part.headers, 'Content-Type'), 'boundary');
    if (!boundary) {
      notes.push('A multipart body had no boundary, so its parts could not be separated.');
      return null;
    }
    const pieces = part.body.split(new RegExp(`^--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*$`, 'm')).slice(1);
    const parts = pieces
      .map((p) => p.replace(/^\r?\n/, ''))
      .map((p) => (/^\r?\n/.test(p) ? { headers: [], body: p.replace(/^\r?\n/, '') } : splitHeadersBody(p)))
      .filter((p) => p.headers.length || p.body.trim());
    const results = parts.map((p) => bestBody(p, notes, depth + 1)).filter((r): r is { html: string; kind: 'html' | 'text' } => r !== null);
    return results.find((r) => r.kind === 'html') ?? results[0] ?? null;
  }
  if (ctype.startsWith('text/html')) return { html: decodeBody(part), kind: 'html' };
  if (ctype.startsWith('text/plain') || !header(part.headers, 'Content-Type')) return { html: textToHtml(decodeBody(part)), kind: 'text' };
  return null;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function looksLikeMessage(raw: string): boolean {
  const first = raw.replace(/^\s+/, '').split(/\r?\n/).slice(0, 40);
  const names = first.filter((l) => HEADER_LINE.test(l)).map((l) => l.slice(0, l.indexOf(':')).toLowerCase());
  return names.includes('from') || names.includes('received') || names.includes('subject') || names.includes('delivered-to') || names.includes('return-path');
}

/** The demo's own address, so a pasted body has someone to be sent to. */
const PASTED_TO = 'you@this-device';

export function parseSource(raw: string, id = 'pasted'): ParsedSource {
  const notes: string[] = [];
  const now = new Date().toISOString();

  if (looksLikeMessage(raw)) {
    const top = splitHeadersBody(raw);
    const body = bestBody(top, notes);
    if (!body) notes.push('No readable text or HTML part was found in this message.');
    const fromRaw = header(top.headers, 'From');
    if (!fromRaw) notes.push('The message has no From header.');
    const dateRaw = header(top.headers, 'Date');
    const date = dateRaw && !Number.isNaN(Date.parse(dateRaw)) ? new Date(dateRaw).toISOString() : now;
    if (!header(top.headers, 'Authentication-Results')) {
      notes.push('There is no Authentication-Results header, so the sender cannot be verified. Copy the full original message to include it.');
    }
    return {
      kind: 'message',
      notes,
      email: {
        id,
        threadId: `t-${id}`,
        messageId: header(top.headers, 'Message-ID') ?? `<${id}@pasted>`,
        from: fromRaw ? parseAddress(fromRaw) : { name: '', address: 'unknown@unknown' },
        to: (header(top.headers, 'To') ?? PASTED_TO).split(',').map((a) => parseAddress(a).address).filter(Boolean),
        subject: decodeEncodedWords(header(top.headers, 'Subject') ?? '(no subject)'),
        date,
        headers: top.headers,
        html: body?.html ?? '',
        unread: true,
      },
    };
  }

  const isHtml = /<[a-z!][\s\S]*>/i.test(raw);
  notes.push('Only the body was pasted, so there are no headers to check the sender against. Paste the full original message to include them.');
  return {
    kind: isHtml ? 'html' : 'text',
    notes,
    email: {
      id,
      threadId: `t-${id}`,
      messageId: `<${id}@pasted>`,
      from: { name: 'Unknown sender', address: 'unknown@unknown' },
      to: [PASTED_TO],
      subject: '(pasted body)',
      date: now,
      headers: [],
      html: isHtml ? raw : textToHtml(raw),
      unread: true,
    },
  };
}
