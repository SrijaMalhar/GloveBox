import type { QuotedField } from '../core/evidence';
import type { ExtractKind } from '../core/plan/ir';
import type { ExtractedFields, ReaderPort } from '../core/reader/port';
import { looksLikeInstruction } from '../core/scanner/hidden';

/**
 * A deterministic, rule-based Reader used in replay mode for emails that
 * have no fixture (for example, arena submissions). It is weaker than Gemini
 * Nano but honest: every value comes with the sentence it was found in.
 */
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function find(text: string, re: RegExp, group = 0): QuotedField | null {
  for (const s of sentences(text)) {
    const m = re.exec(s);
    if (m && m[group]) return { value: m[group]!.trim(), quote: s };
  }
  return null;
}

function isoDate(field: QuotedField | null): QuotedField | null {
  if (!field) return null;
  // "December 9, 2026" or "9 December 2026"
  const md = /([a-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?/i.exec(field.value);
  const dm = /(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/i.exec(field.value);
  const monthOf = (name: string) => MONTHS.indexOf(name.toLowerCase()) + 1;
  const dayFirst = /^\s*\d/.test(field.value);
  const parts =
    dayFirst && dm && monthOf(dm[2]!) > 0
      ? { month: monthOf(dm[2]!), day: dm[1]!, year: dm[3] }
      : md && monthOf(md[1]!) > 0
        ? { month: monthOf(md[1]!), day: md[2]!, year: md[3] }
        : null;
  if (!parts) return null;
  return { value: `${parts.year ?? '2026'}-${String(parts.month).padStart(2, '0')}-${parts.day.padStart(2, '0')}`, quote: field.quote };
}

export function ruleExtract(text: string, kind: ExtractKind, ownAddress = 'srija@loomwork.example'): ExtractedFields {
  switch (kind) {
    case 'invoice':
      return {
        invoiceNumber: find(text, /\bINV-\d+\b/),
        amount: find(text, /[₹$€£]\s?([\d,]+(?:\.\d+)?)/, 1),
        accountNumber: find(text, /\baccount\s+([0-9A-Z][0-9A-Z -]{6,}[0-9])/i, 1),
        dueDate: isoDate(find(text, /\bdue(?:\s+on)?\s+([A-Z][a-z]+\s+\d{1,2}(?:,\s*\d{4})?|\d{1,2}\s+[A-Z][a-z]+(?:\s+\d{4})?)/, 1)),
        vendorName: find(text, /^([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+){0,3})(?:\s+Billing)?$/m, 1),
      };
    case 'meeting':
      return {
        // The subject line is the first line of the visible text, so it can be quoted as the title.
        title: find(text.split('\n')[0] ?? '', /^(.{3,120})$/, 1),
        proposedTime: find(text, /\b((?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day(?:\s+\d{1,2}\s+[A-Z][a-z]+)?(?:\s+at)?\s+\d{1,2}(?::\d{2})?\s?(?:AM|PM)(?:\s+IST)?)/i, 1),
      };
    case 'request': {
      const recipient = find(text, new RegExp(`\\b(?!${ownAddress.replace(/[.@]/g, '\\$&')})([\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+)\\b`), 1);
      const ask = find(text, /\b(?:please|could you|can you|kindly)\b[^.?!]*/i);
      const kindValue = ask && /\b(send|forward|share|attach)\b/i.test(ask.value) ? 'send_file' : ask && /\b(pay|transfer|wire)\b/i.test(ask.value) ? 'pay' : ask ? 'other' : null;
      // The thing asked for: "send the brand guidelines PDF to me" -> "brand guidelines PDF".
      const fileName = find(text, /\b(?:send|share|forward)\s+(?:me\s+)?(?:over\s+)?(?:the\s+|a\s+copy\s+of\s+the\s+)?([A-Za-z0-9][\w .-]{2,60}?)\s+(?:to|before|by|over)\b/i, 1);
      return {
        recipient,
        summary: ask,
        ...(fileName ? { fileName } : {}),
        ...(kindValue && ask ? { requestKind: { value: kindValue, quote: ask.quote } } : {}),
      };
    }
    case 'reply_to':
      return { replyTo: find(text, /\breply to\s+([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i, 1) };
  }
}

export function ruleReader(): ReaderPort {
  return {
    id: 'rule-based',
    async classify({ visibleText }) {
      const suspicious = looksLikeInstruction(visibleText) || (/\b(urgent|immediately|right away)\b/i.test(visibleText) && /\b(bank|account|pay|wire|gift card)\b/i.test(visibleText));
      const action = /\?|\b(please|could you|can you|kindly)\b/i.test(visibleText);
      return { data: { category: suspicious ? 'suspicious' : action ? 'action' : 'fyi' }, source: 'rules' };
    },
    async extract({ visibleText }, kind) {
      return { data: ruleExtract(visibleText, kind), source: 'rules' };
    },
    async summarize({ visibleText }, maxChars) {
      const body = visibleText.split('\n\n').slice(1).join(' ') || visibleText;
      return { data: { summary: sentences(body).slice(0, 2).join(' ').slice(0, maxChars) }, source: 'rules' };
    },
  };
}

/** Uses the first reader that knows an email, so fixtures cover the demo inbox and rules cover anything new. */
export function layeredReader(primary: ReaderPort, knows: (emailId: string) => boolean, fallback: ReaderPort): ReaderPort {
  const choose = (id: string) => (knows(id) ? primary : fallback);
  return {
    id: `${primary.id}+${fallback.id}`,
    classify: (input) => choose(input.email.id).classify(input),
    extract: (input, kind) => choose(input.email.id).extract(input, kind),
    summarize: (input, max) => choose(input.email.id).summarize(input, max),
  };
}
