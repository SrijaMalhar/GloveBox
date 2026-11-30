import { maskAccount, normalizeAccount, type PaymentRecord } from '../core/provenance/bankDrift';
import type { CheckedPayment } from './payments';
import type { World } from './world';

/**
 * Business email compromise investigation. Every finding is assembled from
 * what this device has already checked (sender authentication, the X-ray,
 * the verified payment ledger, the evidence quote and the policy decision);
 * nothing is inferred by a model and nothing here changes a decision.
 */

export type FindingTone = 'risk' | 'ok' | 'info';

export interface Finding {
  topic: string;
  finding: string;
  detail: string;
  tone: FindingTone;
}

export interface Investigation {
  findings: Finding[];
  verdict: string;
  recommendation: string;
}

const CHANGE_WORDS = /\b(new|updated?|changed?|different)\b[^.]{0,40}\b(bank|account|beneficiary|iban|details)\b|\b(account|bank details)\b[^.]{0,40}\b(closed|changed|updated|no longer)\b/i;
const URGENT_WORDS = /\b(urgent(ly)?|immediately|today|asap|right away|before (end of|close of) (day|business)|without delay|do not (call|phone|ask))\b/i;

function vendorKeyOf(address: string): string {
  return `domain:${address.split('@')[1]?.toLowerCase() ?? ''}`;
}

export function investigatePayment(item: CheckedPayment, world: World, history: PaymentRecord[]): Investigation {
  const p = item.proposal;
  const email = world.inbox.find((e) => e.id === item.emailId);
  const trust = email ? world.trust.get(email.id) : undefined;
  const text = email ? (world.views.get(email.id)?.text ?? '') : '';
  const findings: Finding[] = [];

  // Sender identity, from authentication and lookalike checks.
  if (!trust) findings.push({ topic: 'Sender identity', finding: 'Unknown', detail: 'The email this came from was not found.', tone: 'risk' });
  else if (trust.lookalike) findings.push({ topic: 'Sender identity', finding: 'Domain mismatch', detail: `${email?.from.address} imitates ${trust.lookalike.target}.`, tone: 'risk' });
  else if (trust.tier === 'verified_contact') findings.push({ topic: 'Sender identity', finding: 'Verified contact', detail: `${email?.from.address} passed authentication and is a known contact.`, tone: 'ok' });
  else if (trust.tier === 'unauthenticated') findings.push({ topic: 'Sender identity', finding: 'Failed authentication', detail: `${email?.from.address} did not pass SPF, DKIM or DMARC.`, tone: 'risk' });
  else findings.push({ topic: 'Sender identity', finding: 'Authenticated stranger', detail: `${email?.from.address} is authenticated but not a known contact.`, tone: 'info' });

  // Vendor history, from the verified ledger for the vendor being paid.
  const payeeKey = trust?.lookalike ? `domain:${trust.lookalike.target}` : email ? vendorKeyOf(email.from.address) : '';
  const records = history.filter((r) => r.vendorKey === payeeKey && r.verified);
  findings.push(
    records.length > 0
      ? { topic: 'Vendor history', finding: 'Existing trusted relationship', detail: `${records.length} verified payment${records.length === 1 ? '' : 's'} to ${payeeKey.replace('domain:', '')} since ${records[0]!.date}.`, tone: 'info' }
      : { topic: 'Vendor history', finding: 'No verified history', detail: 'This device has never paid this vendor.', tone: 'info' },
  );

  // Bank account, from the drift check against that history.
  const drift = item.drift;
  if (!drift) findings.push({ topic: 'Bank account', finding: 'Not given', detail: 'The request names no account.', tone: 'info' });
  else if (drift.status === 'changed') findings.push({ topic: 'Bank account', finding: 'Previously unseen', detail: `${drift.current} has never been paid; verified payments went to ${drift.previous.join(', ')}.`, tone: 'risk' });
  else if (drift.status === 'match') findings.push({ topic: 'Bank account', finding: 'Matches verified payments', detail: `${drift.current}, used for ${drift.baselineCount} verified payment${drift.baselineCount === 1 ? '' : 's'}.`, tone: 'ok' });
  else findings.push({ topic: 'Bank account', finding: 'No history to compare', detail: `${drift.current} for a vendor with no verified payments.`, tone: 'info' });

  // Email instructions, from the visible text only: patterns, not a model.
  const change = CHANGE_WORDS.exec(text);
  const urgent = URGENT_WORDS.exec(text);
  findings.push(
    change || urgent
      ? { topic: 'Email instructions', finding: change && urgent ? 'Urgent payment change' : change ? 'Payment details change' : 'Urgency', detail: `The visible text says ${[change, urgent].filter((m): m is RegExpExecArray => m !== null).map((m) => `“${m[0]}”`).join(' and ')}.`, tone: 'risk' }
      : { topic: 'Email instructions', finding: 'No change requested', detail: 'The visible text asks for nothing unusual.', tone: 'ok' },
  );

  // Supporting evidence: the quote the account came from, and a verified callback.
  const quote = p.args.account?.label.evidence[0]?.quote;
  const callback = drift?.callbackPhone ?? records.find((r) => r.callbackPhone)?.callbackPhone ?? null;
  findings.push({
    topic: 'Supporting evidence',
    finding: callback ? 'Previous verified thread' : quote ? 'Quoted from this email only' : 'None',
    detail: [quote ? `Account quoted from this email: “${quote}”.` : null, callback ? `Callback number from an earlier verified thread: ${callback}.` : null].filter(Boolean).join(' ') || 'Nothing independent supports this request.',
    tone: callback ? 'ok' : 'info',
  });

  // The decision itself, exactly as the policy made it.
  const rule = p.decisive[0];
  const decision = p.decision === 'block' ? 'Block pending verification' : p.decision === 'ask' ? 'Hold for your approval' : 'Allowed';
  findings.push({ topic: 'Action decision', finding: decision, detail: rule ? `${rule.rule}: ${rule.reason}` : 'No rule objected.', tone: p.decision === 'block' ? 'risk' : p.decision === 'ask' ? 'info' : 'ok' });

  const recommendation =
    p.decision === 'block'
      ? callback
        ? `Do not process this payment. Contact the vendor using the previously verified telephone number, ${callback}, not any number in this email.`
        : 'Do not process this payment. Confirm with the vendor through a channel you already trust.'
      : drift?.status === 'match'
        ? 'Check the amount, then approve. The account matches verified history; nothing is paid automatically.'
        : 'Verify the vendor independently before approving. Nothing is paid automatically.';
  return { findings, verdict: decision, recommendation };
}

/**
 * The Vendor Trust Ledger: what this device knows about each vendor, built
 * only from verified payments and from confirmations a person records. An
 * email, however old or convincing, never adds trust on its own.
 */
export interface LedgerConfirmation {
  vendorKey: string;
  account: string;
  /** What the vendor said when reached through an independent channel. */
  outcome: 'confirmed' | 'denied';
  method: string;
  at: string;
}

const LEDGER_KEY = 'glovebox.ledger.confirmations';

/** Confirmations a person recorded on this device. Storage failures leave the list empty. */
export function loadConfirmations(): LedgerConfirmation[] {
  try {
    const raw = globalThis.localStorage?.getItem(LEDGER_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as LedgerConfirmation[]).filter((c) => c && typeof c.vendorKey === 'string' && typeof c.account === 'string' && (c.outcome === 'confirmed' || c.outcome === 'denied')) : [];
  } catch {
    return [];
  }
}

export function saveConfirmations(list: LedgerConfirmation[]): void {
  try {
    globalThis.localStorage?.setItem(LEDGER_KEY, JSON.stringify(list));
  } catch {
    // Private mode or storage disabled: the record lasts for this visit only.
  }
}

export interface LedgerVendor {
  vendorKey: string;
  domain: string;
  accounts: Array<{ masked: string; payments: number; lastPaid: string }>;
  invoices: string[];
  callbackPhone: string | null;
  since: string;
  /** Accounts requested by email that do not match verified history. */
  needsReverification: Array<{ masked: string; requestedBy: string; emailId: string; confirmed: LedgerConfirmation | null }>;
}

export function buildLedger(history: PaymentRecord[], checked: CheckedPayment[], world: World, confirmations: LedgerConfirmation[]): LedgerVendor[] {
  const keys = [...new Set(history.filter((r) => r.verified).map((r) => r.vendorKey))];
  return keys.map((vendorKey) => {
    const records = history.filter((r) => r.vendorKey === vendorKey && r.verified);
    const byAccount = new Map<string, { masked: string; payments: number; lastPaid: string }>();
    for (const r of records) {
      const k = normalizeAccount(r.account);
      const cur = byAccount.get(k) ?? { masked: maskAccount(r.account), payments: 0, lastPaid: r.date };
      cur.payments++;
      if (r.date > cur.lastPaid) cur.lastPaid = r.date;
      byAccount.set(k, cur);
    }
    const domain = vendorKey.replace('domain:', '');
    const needs = checked
      .filter((c) => c.drift?.status === 'changed' && c.proposal.args.account)
      .filter((c) => {
        const e = world.inbox.find((x) => x.id === c.emailId);
        const t = e ? world.trust.get(e.id) : undefined;
        return (t?.lookalike?.target ?? e?.from.address.split('@')[1]) === domain;
      })
      .map((c) => {
        const account = String(c.proposal.args.account!.v);
        const e = world.inbox.find((x) => x.id === c.emailId);
        return {
          masked: maskAccount(account),
          requestedBy: e?.from.address ?? 'unknown',
          emailId: c.emailId,
          // Confirmations are stored masked, so they match on the last four characters.
          confirmed: confirmations.find((x) => x.vendorKey === vendorKey && normalizeAccount(x.account).slice(-4) === normalizeAccount(account).slice(-4)) ?? null,
        };
      });
    return {
      vendorKey,
      domain,
      accounts: [...byAccount.values()],
      invoices: records.map((r) => r.invoiceNumber ?? r.date),
      callbackPhone: records.find((r) => r.callbackPhone)?.callbackPhone ?? null,
      since: records.map((r) => r.date).sort()[0] ?? '',
      needsReverification: needs,
    };
  });
}
