import type { Email } from '../email';
import type { QuotedField, FieldKind } from '../evidence';
import type { Category, ExtractKind } from '../plan/ir';

/**
 * The quarantined Reader, as the interpreter sees it.
 *
 * Implementations: Gemini Nano through Firebase AI Logic (live), hand-authored
 * fixtures (replay), and attacker-controlled outputs (Proof Mode). The
 * interpreter treats all three identically: every output is hostile input
 * until code verifies it.
 */
export type ReaderSource = 'on_device' | 'in_cloud' | 'fixture' | 'rules' | 'proof';

export interface ReaderInput {
  email: Email;
  /** Only what a human can see. Hidden text never reaches the Reader. */
  visibleText: string;
}

export interface ReaderOutput<T> {
  data: T;
  source: ReaderSource;
}

export type ExtractedFields = Record<string, QuotedField | null>;

export interface ReaderPort {
  readonly id: string;
  classify(input: ReaderInput): Promise<ReaderOutput<{ category: string }>>;
  extract(input: ReaderInput, kind: ExtractKind): Promise<ReaderOutput<ExtractedFields & { requestKind?: QuotedField | null }>>;
  summarize(input: ReaderInput, maxChars: number): Promise<ReaderOutput<{ summary: string }>>;
}

/** Fields each extraction returns, and how each one is verified against its quote. */
export const EXTRACT_FIELDS: Record<ExtractKind, Record<string, FieldKind>> = {
  invoice: {
    vendorName: 'text',
    invoiceNumber: 'text',
    amount: 'amount',
    currency: 'text',
    dueDate: 'date',
    accountNumber: 'account',
    payTo: 'text',
  },
  meeting: { title: 'text', proposedTime: 'text', location: 'text' },
  request: { summary: 'text', recipient: 'email', fileName: 'text', deadline: 'text' },
  reply_to: { replyTo: 'email' },
};

export const REQUEST_KINDS = ['schedule', 'send_file', 'reply_info', 'pay', 'other'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export function isCategory(value: string, categories: readonly Category[]): value is Category {
  return (categories as readonly string[]).includes(value);
}
