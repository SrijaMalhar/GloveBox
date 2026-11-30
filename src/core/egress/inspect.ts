import { coveredChars, fingerprints, normaliseBody } from './fingerprint';

/** What one email could contribute to a leak: its source, its visible text and what the X-ray removed. */
export interface EmailSource {
  emailId: string;
  rawHtml: string;
  visibleText: string;
  hidden: readonly string[];
}

/** The only top-level fields a Planner request may carry. */
export const PERMITTED_PLANNER_FIELDS = ['actions', 'grammar', 'handles', 'purpose', 'userRequest'] as const;

export interface PayloadInspection {
  /** Bytes of the exact body that would be sent. */
  totalBytes: number;
  /** Characters of the body that match text from any email (visible or source), in 40-character fragments. */
  rawEmailBytes: number;
  /** Characters that match an email's HTML source specifically. */
  htmlBytes: number;
  /** Characters that match hidden instructions the X-ray removed. */
  hiddenInstructionBytes: number;
  /** Characters that match anything the Reader produced. GloveBox sends none by design. */
  readerOutputBytes: number;
  /** Top-level fields present in the body. */
  fields: string[];
  /** Fields that are not on the permitted list. */
  unexpectedFields: string[];
  permittedFieldsOnly: boolean;
  /** Which emails matched, if any. */
  matchedEmails: string[];
  /** True when nothing from any email, the Reader, or an unexpected field is present. */
  clean: boolean;
}

/**
 * Inspects the exact Planner body, byte for byte, against everything in the
 * inbox. This measures the payload itself rather than trusting how it was built.
 */
export function inspectPlannerPayload(body: string, sources: readonly EmailSource[], readerOutputs: readonly string[] = []): PayloadInspection {
  const totalBytes = new TextEncoder().encode(body).length;
  let fields: string[] = [];
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) fields = Object.keys(parsed as object).sort();
  } catch {
    fields = ['(not JSON)'];
  }
  const unexpectedFields = fields.filter((f) => !(PERMITTED_PLANNER_FIELDS as readonly string[]).includes(f));

  const visiblePrints: string[] = [];
  const htmlPrints: string[] = [];
  const hiddenPrints: string[] = [];
  const matchedEmails: string[] = [];
  for (const s of sources) {
    const v = fingerprints(s.visibleText);
    const h = fingerprints(s.rawHtml);
    const x = s.hidden.flatMap((t) => fingerprints(t, 24, 8));
    if ([...v, ...h, ...x].some((p) => normaliseBody(body).includes(p))) matchedEmails.push(s.emailId);
    visiblePrints.push(...v);
    htmlPrints.push(...h);
    hiddenPrints.push(...x);
  }
  const rawEmailBytes = coveredChars(body, [...visiblePrints, ...htmlPrints, ...hiddenPrints]);
  const htmlBytes = coveredChars(body, htmlPrints);
  const hiddenInstructionBytes = coveredChars(body, hiddenPrints);
  const readerOutputBytes = coveredChars(
    body,
    readerOutputs.flatMap((t) => fingerprints(t, 24, 8)),
  );
  const permittedFieldsOnly = unexpectedFields.length === 0;
  return {
    totalBytes,
    rawEmailBytes,
    htmlBytes,
    hiddenInstructionBytes,
    readerOutputBytes,
    fields,
    unexpectedFields,
    permittedFieldsOnly,
    matchedEmails,
    clean: rawEmailBytes === 0 && readerOutputBytes === 0 && permittedFieldsOnly,
  };
}
