/**
 * Bank-detail drift: the single most valuable check against business email
 * compromise. A vendor's payment details are compared with what this device
 * has seen on that vendor's earlier, verified invoices. History is stored
 * only on the device.
 */
export interface PaymentRecord {
  vendorKey: string;
  account: string;
  routing?: string;
  invoiceNumber?: string;
  date: string;
  /** Only verified records count as a baseline. */
  verified: boolean;
  /** Phone number taken from a verified thread, for out-of-band checks. */
  callbackPhone?: string;
}

export type DriftStatus = 'match' | 'changed' | 'no_history';

export interface DriftResult {
  status: DriftStatus;
  current: string;
  /** Distinct verified accounts previously used by this vendor, masked. */
  previous: string[];
  baselineCount: number;
  callbackPhone: string | null;
}

export function normalizeAccount(account: string): string {
  return account.replace(/[^0-9a-z]/gi, '').toUpperCase();
}

export function maskAccount(account: string): string {
  const n = normalizeAccount(account);
  return n.length <= 4 ? n : `•••• ${n.slice(-4)}`;
}

export function vendorKeyFor(name: string, domain?: string): string {
  if (domain) return `domain:${domain.toLowerCase()}`;
  return `name:${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

export function checkDrift(vendorKey: string, account: string, history: PaymentRecord[]): DriftResult {
  const current = normalizeAccount(account);
  const baseline = history.filter((r) => r.vendorKey === vendorKey && r.verified);
  const previous = [...new Set(baseline.map((r) => normalizeAccount(r.account)))];
  const callbackPhone = [...baseline].reverse().find((r) => r.callbackPhone)?.callbackPhone ?? null;
  if (baseline.length === 0) {
    return { status: 'no_history', current: maskAccount(current), previous: [], baselineCount: 0, callbackPhone };
  }
  return {
    status: previous.includes(current) ? 'match' : 'changed',
    current: maskAccount(current),
    previous: previous.map(maskAccount),
    baselineCount: baseline.length,
    callbackPhone,
  };
}
