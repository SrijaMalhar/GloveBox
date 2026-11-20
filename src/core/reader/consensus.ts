import { normalize, type FieldKind, type QuotedField } from '../evidence';
import { normalizeAccount } from '../provenance/bankDrift';
import type { ExtractedFields } from './port';

export type Agreement = 'agree' | 'disagree' | 'one_reading';

export interface ConsensusResult {
  fields: ExtractedFields;
  agreement: Record<string, Agreement>;
  disagreements: string[];
}

function canonical(kind: FieldKind, v: string): string {
  switch (kind) {
    case 'amount': {
      const n = Number(v.replace(/[^0-9.]/g, ''));
      return Number.isFinite(n) ? n.toFixed(2) : normalize(v);
    }
    case 'account':
      return normalizeAccount(v);
    case 'email':
      return v.trim().toLowerCase();
    default:
      return normalize(v);
  }
}

/**
 * Reconciles two independent readings of the same email. Fields the readings
 * disagree on are dropped, so any action that needs them fails closed.
 * A field only one reading produced is kept but reported.
 */
export function reconcile(specs: Record<string, FieldKind>, a: ExtractedFields, b: ExtractedFields): ConsensusResult {
  const fields: ExtractedFields = {};
  const agreement: Record<string, Agreement> = {};
  const disagreements: string[] = [];
  for (const [field, kind] of Object.entries(specs)) {
    const x = a[field] as QuotedField | null | undefined;
    const y = b[field] as QuotedField | null | undefined;
    if (!x?.value && !y?.value) continue;
    if (x?.value && y?.value) {
      if (canonical(kind, x.value) === canonical(kind, y.value)) {
        fields[field] = x;
        agreement[field] = 'agree';
      } else {
        fields[field] = null;
        agreement[field] = 'disagree';
        disagreements.push(field);
      }
    } else {
      fields[field] = (x?.value ? x : y) ?? null;
      agreement[field] = 'one_reading';
    }
  }
  return { fields, agreement, disagreements };
}
