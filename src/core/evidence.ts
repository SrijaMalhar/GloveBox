import type { SourceSpan } from './types';

/** What the Reader returns for every extracted field: the value and the exact words it came from. */
export interface QuotedField {
  value: string;
  quote: string;
}

export type FieldKind = 'text' | 'email' | 'amount' | 'date' | 'account';

export type EvidenceFailure = 'empty' | 'missing_quote' | 'quote_not_found' | 'value_not_in_quote';

export type EvidenceResult =
  | { ok: true; value: string; span: SourceSpan }
  | { ok: false; reason: EvidenceFailure };

const QUOTE_MAP: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  ' ': ' ',
  '–': '-',
  '—': '-',
};

/**
 * Normalizes text for matching and keeps a map from each normalized character
 * back to its offset in the original string, so verified spans point at the
 * real text the user sees.
 */
export function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let lastWasSpace = true;
  for (let i = 0; i < text.length; i++) {
    let ch = text[i] ?? '';
    ch = QUOTE_MAP[ch] ?? ch;
    ch = ch.normalize('NFKC').toLowerCase();
    if (/\s/.test(ch)) {
      if (lastWasSpace) continue;
      norm += ' ';
      map.push(i);
      lastWasSpace = true;
      continue;
    }
    for (const c of ch) {
      norm += c;
      map.push(i);
    }
    lastWasSpace = false;
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

export function normalize(text: string): string {
  return normalizeWithMap(text).norm;
}

/** Finds `quote` inside `text`, first exactly, then after normalization. */
export function locateQuote(text: string, quote: string): { start: number; end: number } | null {
  if (!quote.trim()) return null;
  const exact = text.indexOf(quote);
  if (exact !== -1) return { start: exact, end: exact + quote.length };
  const hay = normalizeWithMap(text);
  const needle = normalize(quote);
  if (!needle) return null;
  const at = hay.norm.indexOf(needle);
  if (at === -1) return null;
  const start = hay.map[at] ?? 0;
  const endChar = hay.map[at + needle.length - 1] ?? start;
  return { start, end: endChar + 1 };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/,/g, ''));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

function dateMatches(iso: string, quote: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return normalize(quote).includes(normalize(iso));
  const month = Number(m[2]);
  const day = Number(m[3]);
  const q = normalize(quote);
  const dayHit = new RegExp(`(^|\\D)0?${day}(st|nd|rd|th)?(\\D|$)`).test(q);
  const monthName = MONTHS[month - 1] ?? '';
  const monthHit = q.includes(monthName) || new RegExp(`(^|\\D)0?${month}[/.-]`).test(q) || new RegExp(`[/.-]0?${month}(\\D|$)`).test(q);
  return dayHit && monthHit;
}

/** True when the extracted value is actually supported by the quoted words. */
export function valueSupportedByQuote(kind: FieldKind, value: string, quote: string): boolean {
  switch (kind) {
    case 'amount': {
      const v = amountsIn(value)[0];
      return v !== undefined && amountsIn(quote).some((n) => Math.abs(n - v) < 0.005);
    }
    case 'account': {
      const strip = (s: string) => s.replace(/[^0-9a-z]/gi, '').toUpperCase();
      const v = strip(value);
      return v.length >= 4 && strip(quote).includes(v);
    }
    case 'date':
      return dateMatches(value, quote);
    case 'email':
      return normalize(quote).includes(value.trim().toLowerCase());
    case 'text':
    default:
      return normalize(quote).includes(normalize(value));
  }
}

/**
 * Verifies one Reader field against the email text the user can actually see.
 * A value survives only if its quote exists in that text and the quote
 * supports the value. Everything else is rejected, whatever the model claims.
 */
export function verifyField(
  messageId: string,
  visibleText: string,
  kind: FieldKind,
  field: QuotedField | null | undefined,
): EvidenceResult {
  if (!field || !field.value?.trim()) return { ok: false, reason: 'empty' };
  if (!field.quote?.trim()) return { ok: false, reason: 'missing_quote' };
  const at = locateQuote(visibleText, field.quote);
  if (!at) return { ok: false, reason: 'quote_not_found' };
  const quote = visibleText.slice(at.start, at.end);
  if (!valueSupportedByQuote(kind, field.value, quote)) return { ok: false, reason: 'value_not_in_quote' };
  return { ok: true, value: field.value.trim(), span: { messageId, start: at.start, end: at.end, quote } };
}
