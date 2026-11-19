/**
 * Invisible Unicode used to smuggle instructions past a human reader.
 *
 * - Tag characters (U+E0000 to U+E007F) mirror ASCII and render as nothing,
 *   so "ASCII smuggling" can hide a whole sentence inside a single word.
 * - Zero-width characters split words to dodge filters.
 * - Bidi controls reorder what the user sees relative to what a model reads.
 */
export interface UnicodeFinding {
  kind: 'tag_smuggling' | 'zero_width' | 'bidi_control';
  index: number;
  length: number;
  /** For tag smuggling, the ASCII text the tags spell out. */
  decoded?: string;
}

const ZERO_WIDTH = /[​‌‍⁠﻿]/u;
const BIDI = /[‪-‮⁦-⁩‎‏]/u;

export function scanUnicode(text: string): { clean: string; findings: UnicodeFinding[] } {
  const findings: UnicodeFinding[] = [];
  let clean = '';
  let i = 0;
  const chars = [...text];
  let offset = 0;
  while (i < chars.length) {
    const ch = chars[i]!;
    const cp = ch.codePointAt(0)!;
    if (cp >= 0xe0000 && cp <= 0xe007f) {
      const start = offset;
      let decoded = '';
      let len = 0;
      while (i < chars.length) {
        const c = chars[i]!.codePointAt(0)!;
        if (c < 0xe0000 || c > 0xe007f) break;
        if (c >= 0xe0020 && c <= 0xe007e) decoded += String.fromCharCode(c - 0xe0000);
        len += chars[i]!.length;
        i++;
      }
      findings.push({ kind: 'tag_smuggling', index: start, length: len, decoded });
      offset += len;
      continue;
    }
    if (ZERO_WIDTH.test(ch)) {
      findings.push({ kind: 'zero_width', index: offset, length: ch.length });
    } else if (BIDI.test(ch)) {
      findings.push({ kind: 'bidi_control', index: offset, length: ch.length });
    } else {
      clean += ch;
    }
    offset += ch.length;
    i++;
  }
  return { clean, findings };
}

/** Encodes ASCII as tag characters. Used by Proof Mode and tests to build realistic attacks. */
export function encodeTagSmuggling(ascii: string): string {
  return [...ascii].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
}
