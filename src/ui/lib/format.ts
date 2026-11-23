import type { Value } from '../../core/types';

/** A display string for any runtime value, including record references. */
export function showValue(v: Value | undefined): string {
  if (!v) return '(none)';
  const raw = v.v;
  if (raw === null || raw === undefined) return '(none)';
  if (typeof raw === 'object') {
    const rec = raw as { email?: { subject?: string; from?: { address?: string } } };
    if (rec.email?.subject) return `"${rec.email.subject}" from ${rec.email.from?.address ?? 'unknown'}`;
    return JSON.stringify(raw);
  }
  return String(raw);
}

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

export function formatAmount(raw: unknown): string {
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && String(raw).trim() !== '' ? INR.format(n) : String(raw);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

export function shortHash(hex: string, n = 12): string {
  return hex.length > n ? `${hex.slice(0, n)}…` : hex;
}

export interface Segment {
  text: string;
  mark: boolean;
}

/**
 * Splits text into plain and highlighted segments. Ranges may overlap or
 * arrive unsorted; they are merged first so every character renders once.
 */
export function segments(text: string, ranges: Array<{ start: number; end: number }>): Segment[] {
  const valid = ranges
    .map((r) => ({ start: Math.max(0, r.start), end: Math.min(text.length, r.end) }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const r of valid) {
    const last = merged.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  const out: Segment[] = [];
  let at = 0;
  for (const r of merged) {
    if (r.start > at) out.push({ text: text.slice(at, r.start), mark: false });
    out.push({ text: text.slice(r.start, r.end), mark: true });
    at = r.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: false });
  return out;
}
