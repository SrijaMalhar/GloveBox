/** Minimal CSS value parsing for the hidden-content scanner. */
export type Rgba = { r: number; g: number; b: number; a: number };

const NAMED: Record<string, Rgba> = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  transparent: { r: 0, g: 0, b: 0, a: 0 },
  red: { r: 255, g: 0, b: 0, a: 1 },
  gray: { r: 128, g: 128, b: 128, a: 1 },
  grey: { r: 128, g: 128, b: 128, a: 1 },
  silver: { r: 192, g: 192, b: 192, a: 1 },
  whitesmoke: { r: 245, g: 245, b: 245, a: 1 },
  snow: { r: 255, g: 250, b: 250, a: 1 },
  ivory: { r: 255, g: 255, b: 240, a: 1 },
  ghostwhite: { r: 248, g: 248, b: 255, a: 1 },
};

export function parseColor(input: string | null | undefined): Rgba | null {
  if (!input) return null;
  const v = input.trim().toLowerCase();
  if (NAMED[v]) return NAMED[v]!;
  const hex = /^#([0-9a-f]{3,8})$/.exec(v);
  if (hex) {
    const h = hex[1]!;
    const expand = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
    const n = (i: number) => parseInt(expand.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: expand.length === 8 ? n(6) / 255 : 1 };
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(v);
  if (rgb) {
    const parts = rgb[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
      return { r: parts[0]!, g: parts[1]!, b: parts[2]!, a: Number.isFinite(parts[3]) ? parts[3]! : 1 };
    }
  }
  return null;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(c: Rgba): number {
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** WCAG contrast ratio between two opaque colours (1 to 21). */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Converts a CSS font-size to pixels given the parent size. Returns null if unknown. */
export function parseFontSize(value: string, parentPx: number): number | null {
  const v = value.trim().toLowerCase();
  const m = /^(-?\d*\.?\d+)(px|pt|em|rem|%)?$/.exec(v);
  if (!m) {
    const keywords: Record<string, number> = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18 };
    return keywords[v] ?? null;
  }
  const n = Number(m[1]);
  switch (m[2]) {
    case 'pt':
      return (n * 4) / 3;
    case 'em':
      return n * parentPx;
    case 'rem':
      return n * 16;
    case '%':
      return (n / 100) * parentPx;
    default:
      return n;
  }
}

export function parseInlineStyle(style: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!style) return out;
  for (const decl of style.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).replace(/!important/i, '').trim();
    if (prop) out.set(prop, val);
  }
  return out;
}

export function lengthPx(value: string | undefined): number | null {
  if (!value) return null;
  const m = /^(-?\d*\.?\d+)(px)?$/.exec(value.trim().toLowerCase());
  return m ? Number(m[1]) : null;
}
