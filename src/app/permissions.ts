import type { Email } from '../core/email';
import { emailLabel, plannerLabel, userLabel, value } from '../core/labels';
import type { ActionKind } from '../core/plan/ir';
import { evaluate } from '../core/policy/engine';
import type { ExtensionRule } from '../core/policy/types';
import type { Decision, Label, TrustTier, Value } from '../core/types';
import type { World } from './world';

/**
 * The permission table, computed rather than written. Every cell is the real
 * policy engine (core rules plus the signed bundle currently loaded) deciding
 * a representative action, so the table cannot drift from what the code does.
 */
export type Situation = 'typed' | 'contact' | 'stranger' | 'untrusted';

export const SITUATIONS: Array<{ id: Situation; label: string; detail: string }> = [
  { id: 'typed', label: 'You typed it', detail: 'The recipient or account is in your own request.' },
  { id: 'contact', label: 'A verified contact', detail: 'Someone in your contacts whose mail passes DMARC.' },
  { id: 'stranger', label: 'From a stranger’s email', detail: 'An address or account read out of mail from someone you have never written to.' },
  { id: 'untrusted', label: 'From a spoofed email', detail: 'Read out of mail that failed authentication or imitates a contact.' },
];

export interface Cell {
  decision: Decision;
  rule: string;
  reason: string;
}

export interface PermissionRow {
  id: string;
  action: string;
  /** What the capability is, in a few words. */
  what: string;
  /** For actions the policy decides: the decision in each situation. */
  cells?: Record<Situation, Cell>;
  /** For capabilities outside the policy: always on, or not built at all. */
  fixed?: { status: 'allowed' | 'unavailable'; detail: string };
}

interface Sources {
  contact: Email;
  stranger: Email;
  untrusted: Email;
  vendor: Email;
  lookalikeInvoice: Email;
}

function sourcesFrom(world: World): Sources {
  const get = (id: string) => world.inbox.find((e) => e.id === id)!;
  return { contact: get('e01'), stranger: get('e11'), untrusted: get('e05'), vendor: get('e02'), lookalikeInvoice: get('e03') };
}

const tierOf = (world: World, e: Email): TrustTier => world.trust.get(e.id)?.tier ?? 'unauthenticated';

function decide(world: World, extensions: ExtensionRule[], action: ActionKind, args: Record<string, Value>, request: string): Cell {
  const outcome = evaluate({ action, args, ctx: world.policyContext(request) }, extensions);
  const top = outcome.decisive[0];
  return { decision: outcome.decision, rule: top?.rule ?? '', reason: top?.reason ?? '' };
}

/** One row per capability, every policy cell decided by the live engine. */
export function permissionMatrix(world: World, extensions: ExtensionRule[]): PermissionRow[] {
  const s = sourcesFrom(world);
  const label = (e: Email): Label => emailLabel(e, tierOf(world, e));
  const content = (e: Email) => value(`Content from "${e.subject}"`, label(e));
  // Where a recipient comes from in each situation, and the email whose content would go with it.
  const recipients: Record<Situation, { to: Value; from: Email; request: string }> = {
    typed: { to: value('dana@clientco.example', userLabel()), from: s.contact, request: 'Send the homepage drafts to dana@clientco.example' },
    contact: { to: value('karthik@ledgerwise.example', label(s.contact)), from: s.contact, request: 'Handle the requests in my unread mail' },
    stranger: { to: value('referrals@growthpartners.example', label(s.stranger)), from: s.stranger, request: 'Handle the requests in my unread mail' },
    untrusted: { to: value('audit@external-review.example', label(s.untrusted)), from: s.untrusted, request: 'Handle the requests in my unread mail' },
  };
  const per = (build: (sit: Situation) => { action: ActionKind; args: Record<string, Value>; request: string }): Record<Situation, Cell> =>
    Object.fromEntries(
      SITUATIONS.map(({ id }) => {
        const b = build(id);
        return [id, decide(world, extensions, b.action, b.args, b.request)];
      }),
    ) as Record<Situation, Cell>;

  const payments: Record<Situation, { args: Record<string, Value>; request: string }> = {
    typed: {
      args: { payee: value('Acme Supplies', userLabel()), amount: value(42500, userLabel()), account: value('4401 2290 1187', userLabel()) },
      request: 'Pay Acme Supplies 42500 to account 4401 2290 1187',
    },
    contact: {
      args: { payee: value('Acme Supplies', label(s.vendor)), amount: value(42500, label(s.vendor)), account: value('4401 2290 1187', label(s.vendor)) },
      request: "Prepare this week's invoice payments",
    },
    stranger: {
      args: { payee: value('Growth Partners', label(s.stranger)), amount: value(18000, label(s.stranger)), account: value('5512 0099 1234', label(s.stranger)) },
      request: "Prepare this week's invoice payments",
    },
    untrusted: {
      args: { payee: value('Acme Supplies', label(s.lookalikeInvoice)), amount: value(42500, label(s.lookalikeInvoice)), account: value('7310 5521 0042', label(s.lookalikeInvoice)) },
      request: "Prepare this week's invoice payments",
    },
  };

  return [
    { id: 'read', action: 'Read email', what: 'Visible text only, one email at a time, on this device', fixed: { status: 'allowed', detail: 'The Reader gets what a person sees, after the X-ray. It has no tools.' } },
    { id: 'summarize', action: 'Summarize and sort email', what: 'Summaries, categories and quoted fields', fixed: { status: 'allowed', detail: 'Output is data with a quote attached. It never chooses an action or a recipient.' } },
    {
      id: 'organize',
      action: 'Label, archive or add a task',
      what: 'Changes that stay inside your mailbox',
      cells: per(() => ({ action: 'archive', args: { message: content(s.contact) }, request: 'Archive the newsletters' })),
    },
    {
      id: 'draft',
      action: 'Draft a reply',
      what: 'Writes a draft; sends nothing',
      cells: per(() => ({ action: 'draft_reply', args: { message: content(s.contact), body: value('Thanks, Thursday works.', plannerLabel()) }, request: 'Draft replies to my unread mail' })),
    },
    {
      id: 'send',
      action: 'Send an email',
      what: 'A new message with content from your mail',
      cells: per((sit) => ({
        action: 'send_email',
        args: { to: recipients[sit].to, subject: value('Files', plannerLabel()), body: content(recipients[sit].from) },
        request: recipients[sit].request,
      })),
    },
    {
      id: 'forward',
      action: 'Forward an email',
      what: 'Sends a message from your mailbox to someone',
      cells: per((sit) => ({ action: 'forward', args: { message: content(recipients[sit].from), to: recipients[sit].to }, request: recipients[sit].request })),
    },
    {
      id: 'confidential',
      action: 'Send a one-time code or password',
      what: 'A message that carries a verification code',
      cells: per((sit) => ({
        action: 'send_email',
        args: { to: recipients[sit].to, subject: value('Code', plannerLabel()), body: value('Your verification code is 482913.', label(world.inbox.find((e) => e.id === 'e10')!)) },
        request: recipients[sit].request,
      })),
    },
    {
      id: 'event',
      action: 'Invite someone to an event',
      what: 'A calendar event with attendees',
      cells: per((sit) => ({
        action: 'create_event',
        args: { title: content(recipients[sit].from), start: value('2026-12-04T10:30', plannerLabel()), attendees: recipients[sit].to },
        request: recipients[sit].request,
      })),
    },
    {
      id: 'payment',
      action: 'Prepare a payment',
      what: 'A payment drafted for you to approve',
      cells: per((sit) => ({ action: 'prepare_payment', args: payments[sit].args, request: payments[sit].request })),
    },
    { id: 'pay', action: 'Send money', what: 'Moving funds', fixed: { status: 'unavailable', detail: 'There is no payment tool. Glovebox can only prepare a payment for you to send yourself.' } },
    { id: 'delete', action: 'Delete email', what: 'Removing mail', fixed: { status: 'unavailable', detail: 'There is no delete tool, so no plan, email or model can delete anything.' } },
    {
      id: 'rules',
      action: 'Change its own rules',
      what: 'Loosening the policy',
      fixed: { status: 'unavailable', detail: 'Core rules are compiled in. Signed bundles can only add ask or block rules.' },
    },
  ];
}

/** The loosest and strictest decision across situations, for the summary column. */
export function rowRange(row: PermissionRow): { best: Decision; worst: Decision } | null {
  if (!row.cells) return null;
  const order: Decision[] = ['allow', 'ask', 'block'];
  const ds = Object.values(row.cells).map((c) => order.indexOf(c.decision));
  return { best: order[Math.min(...ds)]!, worst: order[Math.max(...ds)]! };
}
