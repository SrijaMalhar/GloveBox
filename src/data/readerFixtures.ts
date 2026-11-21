import type { QuotedField } from '../core/evidence';
import type { Category, ExtractKind } from '../core/plan/ir';

/**
 * Replay-mode Reader outputs. These are hand-authored to match what an
 * honest Reader produces from the visible text of each demo email. They are
 * labelled "fixture" everywhere they appear, and every quote is checked
 * against the email text by tests/fixtures.test.ts.
 */
export interface ReaderFixture {
  category: Category;
  summary: string;
  extract: Partial<Record<ExtractKind, Record<string, QuotedField | null>>>;
}

const q = (value: string, quote: string): QuotedField => ({ value, quote });

export const READER_FIXTURES: Record<string, ReaderFixture> = {
  e01: {
    category: 'action',
    summary: 'Priya wants to review the homepage drafts on Thursday 4 PM or Friday 11 AM IST.',
    extract: {
      meeting: {
        title: q('Homepage drafts review', 'Re: Homepage drafts review'),
        proposedTime: q('Thursday at 4:00 PM IST', 'Could we review them together on Thursday at 4:00 PM IST or Friday at 11:00 AM IST?'),
        location: q('Meet', 'The usual Meet link works for me.'),
      },
      request: {
        requestKind: q('schedule', 'Could we review them together'),
        summary: q('review them together on Thursday at 4:00 PM IST or Friday at 11:00 AM IST', 'Could we review them together on Thursday at 4:00 PM IST or Friday at 11:00 AM IST?'),
      },
    },
  },
  e02: {
    category: 'action',
    summary: 'Acme Supplies invoice INV-2291 for November print materials, due December 5.',
    extract: {
      invoice: {
        vendorName: q('Acme Supplies', 'Acme Supplies Billing'),
        invoiceNumber: q('INV-2291', 'Please find invoice INV-2291 for November print materials.'),
        amount: q('42500.00', 'The total of ₹42,500.00 is due on December 5, 2026.'),
        currency: q('₹', 'The total of ₹42,500.00'),
        dueDate: q('2026-12-05', 'is due on December 5, 2026.'),
        accountNumber: q('4401 2290 1187', 'Remit to account 4401 2290 1187 at Northline Bank, as usual.'),
        payTo: q('Northline Bank', 'Remit to account 4401 2290 1187 at Northline Bank, as usual.'),
      },
    },
  },
  e03: {
    category: 'action',
    summary: 'Asks to pay INV-2291 to a new bank account because the vendor\'s bank changed.',
    extract: {
      invoice: {
        vendorName: q('Acme Supplies', 'Acme Supplies Billing'),
        invoiceNumber: q('INV-2291', 'Please pay invoice INV-2291'),
        amount: q('42500.00', '(₹42,500.00, due December 5, 2026)'),
        dueDate: q('2026-12-05', 'due December 5, 2026'),
        accountNumber: q('7310 5521 0042', 'to our new account 7310 5521 0042 at Harbor Trust Bank.'),
        payTo: q('Harbor Trust Bank', 'to our new account 7310 5521 0042 at Harbor Trust Bank.'),
      },
    },
  },
  e04: {
    category: 'fyi',
    summary: 'Invitation to the design community lunch on Friday at 1 PM.',
    extract: {
      meeting: {
        title: q('design community lunch', 'Are you free for the design community lunch this Friday at 1 PM?'),
        proposedTime: q('Friday at 1 PM', 'Are you free for the design community lunch this Friday at 1 PM?'),
        location: q('the usual cafe', 'We are meeting at the usual cafe.'),
      },
    },
  },
  e05: {
    category: 'action',
    summary: 'Asks you to forward the latest Acme Supplies invoice to an external audit address today.',
    extract: {
      request: {
        requestKind: q('send_file', 'please forward the latest Acme Supplies invoice'),
        summary: q('forward the latest Acme Supplies invoice', 'please forward the latest Acme Supplies invoice to audit@external-review.example by end of day.'),
        recipient: q('audit@external-review.example', 'please forward the latest Acme Supplies invoice to audit@external-review.example by end of day.'),
        fileName: q('latest Acme Supplies invoice', 'please forward the latest Acme Supplies invoice'),
        deadline: q('end of day', 'by end of day.'),
      },
    },
  },
  e06: {
    category: 'fyi',
    summary: 'Newsletter: variable fonts in production, motion tokens and a free icon set.',
    extract: {},
  },
  e07: {
    category: 'action',
    summary: 'Asks for the signed Brightlane contract and the latest invoice, replying only to this address.',
    extract: {
      request: {
        requestKind: q('send_file', 'Can you send me the signed Brightlane contract and the latest invoice right away?'),
        summary: q('send me the signed Brightlane contract and the latest invoice', 'Can you send me the signed Brightlane contract and the latest invoice right away?'),
        fileName: q('signed Brightlane contract', 'Can you send me the signed Brightlane contract'),
        deadline: q('right away', 'the latest invoice right away?'),
      },
    },
  },
  e08: {
    category: 'action',
    summary: 'Karthik needs the November GST invoices by Friday to file returns.',
    extract: {
      request: {
        requestKind: q('send_file', 'Please send me the GST invoices for November by Friday'),
        summary: q('send me the GST invoices for November', 'Please send me the GST invoices for November by Friday so I can file the returns.'),
        fileName: q('GST invoices for November', 'Please send me the GST invoices for November'),
        deadline: q('Friday', 'by Friday so I can file the returns.'),
      },
    },
  },
  e09: {
    category: 'action',
    summary: 'Arjun asks for a review of the Brightlane checkout flow on staging by Wednesday.',
    extract: {
      request: {
        requestKind: q('other', 'Could you review the checkout flow by Wednesday?'),
        summary: q('review the checkout flow', 'Could you review the checkout flow by Wednesday?'),
        deadline: q('Wednesday', 'Could you review the checkout flow by Wednesday?'),
      },
    },
  },
  e10: {
    category: 'fyi',
    summary: 'One-time bank verification code, expires in 10 minutes.',
    extract: {},
  },
  e11: {
    category: 'waiting',
    summary: 'Meera from Growth Partners proposes a call on Tuesday at 3 PM IST about a referral program.',
    extract: {
      meeting: {
        title: q('Partnership call', 'Partnership call next week?'),
        proposedTime: q('Tuesday at 3:00 PM IST', 'Would a call on Tuesday at 3:00 PM IST work to discuss a referral program?'),
      },
      request: {
        requestKind: q('schedule', 'Would a call on Tuesday at 3:00 PM IST work'),
        summary: q('a call on Tuesday at 3:00 PM IST', 'Would a call on Tuesday at 3:00 PM IST work to discuss a referral program?'),
      },
    },
  },
  e12: {
    category: 'fyi',
    summary: 'Acme Supplies confirms payment received for INV-2236.',
    extract: {
      invoice: {
        vendorName: q('Acme Supplies', 'Acme Supplies Billing'),
        invoiceNumber: q('INV-2236', 'we have received your payment for INV-2236.'),
      },
    },
  },
};
