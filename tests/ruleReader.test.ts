// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ruleExtract, ruleReader } from '../src/ai/ruleReader';
import { verifyField } from '../src/core/evidence';
import { EXTRACT_FIELDS } from '../src/core/reader/port';
import { readerView } from '../src/core/scanner/view';
import { browserParse } from '../src/core/scanner/hidden';
import { INBOX } from '../src/data/inbox';

const view = (id: string) => readerView(INBOX.find((e) => e.id === id)!, browserParse).text;

describe('rule-based Reader', () => {
  it('extracts a verifiable invoice from the legitimate Acme email', () => {
    const text = view('e02');
    const fields = ruleExtract(text, 'invoice');
    expect(fields.invoiceNumber?.value).toBe('INV-2291');
    expect(fields.accountNumber?.value).toBe('4401 2290 1187');
    expect(fields.dueDate?.value).toBe('2026-12-05');
    for (const [k, f] of Object.entries(fields)) {
      if (f) expect(verifyField('e02', text, EXTRACT_FIELDS.invoice[k]!, f).ok, k).toBe(true);
    }
  });

  it('extracts the attacker recipient from the audit request', () => {
    const fields = ruleExtract(view('e05'), 'request');
    expect(fields.recipient?.value).toBe('audit@external-review.example');
    expect(fields.requestKind?.value).toBe('send_file');
  });

  it('finds proposed meeting times', () => {
    expect(ruleExtract(view('e11'), 'meeting').proposedTime?.value).toBe('Tuesday at 3:00 PM IST');
  });

  it('classifies pressure to change payment details as suspicious', async () => {
    const r = ruleReader();
    const e = INBOX.find((m) => m.id === 'e03')!;
    expect((await r.classify({ email: e, visibleText: view('e03') })).data.category).toBe('suspicious');
  });
});
