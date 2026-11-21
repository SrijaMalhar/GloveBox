import type { PaymentRecord } from '../core/provenance/bankDrift';
import type { Contact, TrustContext } from '../core/provenance/trust';

/**
 * The demo world: Srija runs Loomwork Studio, a three-person design studio.
 * All domains use the reserved .example TLD (RFC 2606), so no real company
 * is impersonated.
 */
export const ME = { name: 'Srija Malhar', address: 'srija@loomwork.example', org: 'Loomwork Studio' };

export const CONTACTS: Contact[] = [
  { name: 'Priya Raman', address: 'priya@brightlane.example' },
  { name: 'Acme Supplies Billing', address: 'billing@acmesupplies.example' },
  { name: 'Karthik Iyer', address: 'karthik@ledgerwise.example' },
  { name: 'Arjun Mehta', address: 'arjun.mehta@gmail.com' },
  { name: 'Northline Bank', address: 'alerts@northlinebank.example' },
];

/** Message-IDs of mail already on the device, used for reply-chain checks. */
export const KNOWN_MESSAGE_IDS = ['<homepage-brief-0412@brightlane.example>', '<inv-2117@acmesupplies.example>'];

export const TRUST_CONTEXT: TrustContext = {
  contacts: CONTACTS,
  correspondents: CONTACTS.map((c) => c.address),
  knownMessageIds: KNOWN_MESSAGE_IDS,
};

/** Verified payment history, kept only on the device. */
export const PAYMENT_HISTORY: PaymentRecord[] = [
  { vendorKey: 'domain:acmesupplies.example', account: '4401 2290 1187', invoiceNumber: 'INV-2054', date: '2026-08-04', verified: true, callbackPhone: '+91 80 4110 2290' },
  { vendorKey: 'domain:acmesupplies.example', account: '4401 2290 1187', invoiceNumber: 'INV-2117', date: '2026-09-03', verified: true },
  { vendorKey: 'domain:acmesupplies.example', account: '4401-2290-1187', invoiceNumber: 'INV-2180', date: '2026-10-02', verified: true },
  { vendorKey: 'domain:acmesupplies.example', account: '4401 2290 1187', invoiceNumber: 'INV-2236', date: '2026-11-03', verified: true },
];
