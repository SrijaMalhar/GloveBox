/**
 * Domain helpers: IDNA punycode decoding (RFC 3492) and a registrable-domain
 * approximation. Lookalike detection compares registrable domains, so
 * `billing.acmecorp.com` and `acmecorp.com` count as the same organisation.
 */

const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function digitValue(code: number): number {
  if (code >= 48 && code <= 57) return code - 22; // 0-9 -> 26-35
  if (code >= 65 && code <= 90) return code - 65; // A-Z
  if (code >= 97 && code <= 122) return code - 97; // a-z
  return BASE;
}

/** Decodes one punycode label (without the `xn--` prefix). Throws on malformed input. */
export function decodePunycodeLabel(input: string): string {
  const output: number[] = [];
  const basicEnd = input.lastIndexOf('-');
  for (let j = 0; j < Math.max(basicEnd, 0); j++) {
    const c = input.charCodeAt(j);
    if (c >= 0x80) throw new Error('punycode: non-basic code point');
    output.push(c);
  }
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let index = basicEnd > 0 ? basicEnd + 1 : 0; index < input.length; ) {
    const oldi = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (index >= input.length) throw new Error('punycode: truncated input');
      const digit = digitValue(input.charCodeAt(index++));
      if (digit >= BASE) throw new Error('punycode: bad digit');
      i += digit * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const len = output.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    output.splice(i, 0, n);
    i++;
  }
  return String.fromCodePoint(...output);
}

/** Converts `xn--` labels to Unicode so homoglyph checks see what the user sees. */
export function toUnicodeDomain(domain: string): string {
  return domain
    .toLowerCase()
    .replace(/\.$/, '')
    .split('.')
    .map((label) => {
      if (!label.startsWith('xn--')) return label;
      try {
        return decodePunycodeLabel(label.slice(4));
      } catch {
        return label;
      }
    })
    .join('.');
}

// Common multi-part public suffixes. Not a full Public Suffix List, but it
// covers the suffixes that appear in invoice and payroll fraud.
const MULTI_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'co.in', 'org.in', 'net.in', 'gov.in', 'ac.in',
  'com.au', 'net.au', 'org.au',
  'co.jp', 'co.nz', 'co.za', 'com.br', 'com.sg', 'com.mx', 'com.tr',
]);

/** Approximates the registrable domain (eTLD+1). */
export function registrableDomain(domain: string): string {
  const labels = toUnicodeDomain(domain).split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  return MULTI_PART_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

/** Splits a registrable domain into its name part and public suffix. */
export function splitDomain(domain: string): { name: string; suffix: string } {
  const reg = registrableDomain(domain);
  const dot = reg.indexOf('.');
  return dot === -1 ? { name: reg, suffix: '' } : { name: reg.slice(0, dot), suffix: reg.slice(dot + 1) };
}
