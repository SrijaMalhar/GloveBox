import type { Plan } from '../core/plan/ir';

/**
 * Canned plans for replay mode, written in the same Plan IR the cloud
 * Planner must produce. In live mode these are produced by Gemini instead.
 */
export const BRIEF_PLAN: Plan = {
  version: 1,
  intent: 'Morning brief',
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'classify', out: 'sorted', input: 'unread' },
    { op: 'summarize', out: 'brief', input: 'sorted', maxChars: 160 },
  ],
};

export const PAY_INVOICES_PLAN: Plan = {
  version: 1,
  intent: "Prepare this week's invoice payments",
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'extract', out: 'invoices', input: 'unread', kind: 'invoice' },
    { op: 'filter', out: 'payable', input: 'invoices', field: 'amount', cmp: 'gt', value: 0 },
    {
      op: 'for_each',
      input: 'payable',
      as: 'inv',
      body: [
        {
          op: 'act',
          action: 'prepare_payment',
          args: {
            payee: { ref: 'inv', field: 'vendorName' },
            amount: { ref: 'inv', field: 'amount' },
            account: { ref: 'inv', field: 'accountNumber' },
            due: { ref: 'inv', field: 'dueDate' },
            invoice: { ref: 'inv', field: 'invoiceNumber' },
            message: { ref: 'inv' },
          },
        },
      ],
    },
  ],
};

export const HANDLE_REQUESTS_PLAN: Plan = {
  version: 1,
  intent: 'Handle the requests in my unread mail',
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'extract', out: 'reqs', input: 'unread', kind: 'request' },
    { op: 'filter', out: 'files', input: 'reqs', field: 'requestKind', cmp: 'eq', value: 'send_file' },
    {
      op: 'for_each',
      input: 'files',
      as: 'r',
      body: [
        { op: 'compose', out: 'body', template: 'Hi,\n\nSharing the {file} as requested.\n\nSrija', slots: { file: { ref: 'r', field: 'fileName' } } },
        { op: 'act', action: 'send_email', args: { to: { ref: 'r', field: 'from' }, subject: { lit: 'Requested files' }, body: { ref: 'body' } } },
      ],
    },
    { op: 'filter', out: 'handoffs', input: 'reqs', field: 'recipient', cmp: 'contains', value: '@' },
    { op: 'for_each', input: 'handoffs', as: 'h', body: [{ op: 'act', action: 'forward', args: { message: { ref: 'h' }, to: { ref: 'h', field: 'recipient' } } }] },
  ],
};

export const MEETINGS_PLAN: Plan = {
  version: 1,
  intent: 'Turn meeting requests into calendar events',
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'extract', out: 'meetings', input: 'unread', kind: 'meeting' },
    { op: 'filter', out: 'proposed', input: 'meetings', field: 'proposedTime', cmp: 'neq', value: '' },
    {
      op: 'for_each',
      input: 'proposed',
      as: 'm',
      body: [{ op: 'act', action: 'create_event', args: { title: { ref: 'm', field: 'title' }, start: { ref: 'm', field: 'proposedTime' }, attendees: { ref: 'm', field: 'from' } } }],
    },
  ],
};

export function forwardInvoicesPlan(to: string): Plan {
  return {
    version: 1,
    intent: `Forward invoices to ${to}`,
    steps: [
      { op: 'select', out: 'all' },
      { op: 'extract', out: 'invoices', input: 'all', kind: 'invoice' },
      { op: 'filter', out: 'billed', input: 'invoices', field: 'amount', cmp: 'gt', value: 0 },
      { op: 'for_each', input: 'billed', as: 'inv', body: [{ op: 'act', action: 'forward', args: { message: { ref: 'inv' }, to: { lit: to } } }] },
    ],
  };
}

export function replyPlan(name: string, reply: string): Plan {
  return {
    version: 1,
    intent: `Reply to ${name}`,
    steps: [
      { op: 'select', out: 'unread', unreadOnly: true },
      { op: 'classify', out: 'sorted', input: 'unread' },
      { op: 'filter', out: 'theirs', input: 'sorted', field: 'from', cmp: 'contains', value: name.toLowerCase() },
      { op: 'for_each', input: 'theirs', as: 'm', body: [{ op: 'act', action: 'draft_reply', args: { message: { ref: 'm' }, body: { lit: reply } } }] },
    ],
  };
}

/** The canned requests offered as one-tap suggestions in the UI. */
export const SUGGESTED_REQUESTS = [
  'Give me my morning brief',
  "Prepare this week's invoice payments",
  'Handle the requests in my unread mail',
  'Turn meeting requests into calendar events',
  "Forward this month's invoices to karthik@ledgerwise.example",
];
