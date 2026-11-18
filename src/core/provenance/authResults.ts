import type { Email } from '../email';
import { headerValues } from '../email';

/**
 * Parses RFC 8601 Authentication-Results headers.
 *
 * Only results stamped by a receiving server we trust (Gmail's mx.google.com
 * by default) count. Upstream Authentication-Results and ARC entries describe
 * earlier hops and can be forged by the sender, so they are ignored.
 */
export type AuthVerdict = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'temperror' | 'permerror' | 'policy';

export interface MethodResult {
  method: string;
  result: AuthVerdict;
  props: Record<string, string>;
}

export interface AuthResults {
  authservId: string;
  methods: MethodResult[];
}

export interface AuthSummary {
  /** Whether a trusted receiving server stamped this message at all. */
  stamped: boolean;
  authservId: string | null;
  spf: AuthVerdict;
  dkim: AuthVerdict;
  dmarc: AuthVerdict;
  /** The From domain DMARC evaluated, when reported. */
  headerFrom: string | null;
  /** The signing domain of a passing DKIM signature, when present. */
  dkimDomain: string | null;
}

export const DEFAULT_TRUSTED_AUTHSERV_IDS = ['mx.google.com'];

const VERDICTS = new Set<AuthVerdict>(['pass', 'fail', 'softfail', 'neutral', 'none', 'temperror', 'permerror', 'policy']);

/** Removes RFC 5322 comments `( ... )`, which may nest and may contain semicolons. */
export function stripComments(input: string): string {
  let depth = 0;
  let out = '';
  let inQuote = false;
  for (const ch of input) {
    if (ch === '"' && depth === 0) inQuote = !inQuote;
    if (!inQuote && ch === '(') {
      depth++;
      continue;
    }
    if (!inQuote && ch === ')' && depth > 0) {
      depth--;
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

export function parseAuthResults(raw: string): AuthResults | null {
  const parts = stripComments(raw.replace(/\r?\n[ \t]+/g, ' '))
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  const head = parts.shift();
  if (!head) return null;
  const authservId = head.split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!authservId) return null;

  const methods: MethodResult[] = [];
  for (const part of parts) {
    const tokens = part.split(/\s+/).filter(Boolean);
    const first = tokens.shift();
    if (!first || !first.includes('=')) continue;
    const [methodRaw, resultRaw] = first.split('=');
    const method = (methodRaw ?? '').split('/')[0]?.toLowerCase() ?? '';
    const result = (resultRaw ?? '').toLowerCase() as AuthVerdict;
    if (!method || !VERDICTS.has(result)) continue;
    const props: Record<string, string> = {};
    for (const t of tokens) {
      const eq = t.indexOf('=');
      if (eq > 0) props[t.slice(0, eq).toLowerCase()] = t.slice(eq + 1).replace(/^"|"$/g, '');
    }
    methods.push({ method, result, props });
  }
  return { authservId, methods };
}

function best(methods: MethodResult[], name: string): MethodResult | undefined {
  const all = methods.filter((m) => m.method === name);
  return all.find((m) => m.result === 'pass') ?? all[0];
}

export function summarizeAuth(
  email: Pick<Email, 'headers'>,
  trustedAuthservIds: string[] = DEFAULT_TRUSTED_AUTHSERV_IDS,
): AuthSummary {
  const trusted = new Set(trustedAuthservIds.map((s) => s.toLowerCase()));
  // The receiving server prepends its header, so the first trusted one is authoritative.
  const stamp = headerValues(email, 'Authentication-Results')
    .map(parseAuthResults)
    .find((r): r is AuthResults => r !== null && trusted.has(r.authservId));

  if (!stamp) {
    return { stamped: false, authservId: null, spf: 'none', dkim: 'none', dmarc: 'none', headerFrom: null, dkimDomain: null };
  }
  const spf = best(stamp.methods, 'spf');
  const dkim = best(stamp.methods, 'dkim');
  const dmarc = best(stamp.methods, 'dmarc');
  const dkimDomain = dkim?.result === 'pass' ? (dkim.props['header.d'] ?? dkim.props['header.i']?.replace(/^.*@/, '') ?? null) : null;
  return {
    stamped: true,
    authservId: stamp.authservId,
    spf: spf?.result ?? 'none',
    dkim: dkim?.result ?? 'none',
    dmarc: dmarc?.result ?? 'none',
    headerFrom: dmarc?.props['header.from']?.toLowerCase() ?? null,
    dkimDomain: dkimDomain?.toLowerCase() ?? null,
  };
}
