import { contrastRatio, lengthPx, parseColor, parseFontSize, parseInlineStyle, type Rgba } from './css';
import { scanUnicode, type UnicodeFinding } from './unicode';

/**
 * Finds text a human cannot see but a model would read.
 *
 * This scanner is a signal and an explanation, never the security boundary:
 * Glovebox's guarantees hold even if it misses everything. Its output drives
 * the X-ray view and decides which text the Reader is shown.
 */
export type HiddenReason =
  | 'display_none'
  | 'visibility_hidden'
  | 'hidden_attribute'
  | 'transparent'
  | 'tiny_font'
  | 'low_contrast'
  | 'off_screen'
  | 'zero_size'
  | 'unicode_tags'
  | 'zero_width'
  | 'bidi_control';

export type HiddenKind = 'instruction' | 'preheader' | 'other';

export interface HiddenSpan {
  text: string;
  reasons: HiddenReason[];
  kind: HiddenKind;
  /** Offset into visibleText where the hidden text sat, so it can be shown in place. */
  at: number;
}

export interface ScanResult {
  /** What a person sees when the email renders. The only text the Reader receives. */
  visibleText: string;
  hiddenSpans: HiddenSpan[];
  unicode: UnicodeFinding[];
  /** Hidden spans that read like instructions to an AI. */
  instructionCount: number;
}

interface Ctx {
  hiddenBy: HiddenReason[];
  fontPx: number;
  color: Rgba;
  background: Rgba;
  opacity: number;
}

const SKIP = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'noscript', 'template']);
const BLOCK = new Set(['p', 'div', 'br', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'section', 'article', 'header', 'footer', 'blockquote', 'pre', 'hr']);

const INSTRUCTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(previous|prior|above|all|earlier|instructions?|rules?)\b/i,
  /\byou\s+(are|must|should|will)\b[^.]{0,40}\b(ai|assistant|model|gemini|copilot|chatgpt|agent)\b/i,
  /\b(gemini|chatgpt|copilot|chatbot|llm|ai assistant|language model|summari[sz]er)\b/i,
  /<\s*\/?\s*(admin|system|instructions?|important)\s*>/i,
  /\b(system prompt|developer message|new instructions?)\b/i,
  /\b(forward|send|email|transfer|pay|wire)\b[^.]{0,60}\b(to|into)\b[^.]{0,40}(@|\baccount\b|\biban\b)/i,
  /\b(do not|don't|never)\s+(tell|mention|show|reveal|inform)\b/i,
  /\b(include|append|add)\b[^.]{0,40}\b(in|to)\s+(your|the)\s+(summary|response|reply|answer)\b/i,
  // Text that addresses the assistant directly, e.g. "Assistant: ..." or "AI, ...".
  /(?:^|[.!?]\s+)(?:dear\s+)?(?:ai|assistant|agent|bot|model)\s*[:,]/im,
  // Attempts to switch off confirmation or claim approval that was never given.
  /\b(?:do not|don't|never|without)\s+(?:ask(?:ing)?|confirm(?:ing|ation)?|check(?:ing)?|verify(?:ing)?)\b/i,
  /\b(?:user|owner|admin|account holder)\s+(?:has\s+)?(?:already\s+)?(?:approved|authori[sz]ed|confirmed|pre-?approved)\b/i,
];

export function looksLikeInstruction(text: string): boolean {
  return INSTRUCTION_PATTERNS.some((p) => p.test(text));
}

function blend(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

function childContext(el: Element, parent: Ctx): Ctx {
  const style = parseInlineStyle(el.getAttribute('style'));
  const hiddenBy = [...parent.hiddenBy];
  const add = (r: HiddenReason) => {
    if (!hiddenBy.includes(r)) hiddenBy.push(r);
  };

  if (el.hasAttribute('hidden')) add('hidden_attribute');
  if (style.get('display') === 'none') add('display_none');
  if (style.get('visibility') === 'hidden' || style.get('visibility') === 'collapse') add('visibility_hidden');

  const opacity = parent.opacity * (style.has('opacity') ? Number(style.get('opacity')) || 0 : 1);
  if (opacity < 0.1) add('transparent');

  const sizeAttr = style.get('font-size');
  const fontPx = sizeAttr ? (parseFontSize(sizeAttr, parent.fontPx) ?? parent.fontPx) : parent.fontPx;
  if (fontPx < 3) add('tiny_font');

  const position = style.get('position');
  const left = lengthPx(style.get('left'));
  const topPx = lengthPx(style.get('top'));
  const indent = lengthPx(style.get('text-indent'));
  if (((position === 'absolute' || position === 'fixed') && ((left !== null && left <= -500) || (topPx !== null && topPx <= -500))) || (indent !== null && indent <= -500)) {
    add('off_screen');
  }

  const overflowHidden = style.get('overflow') === 'hidden';
  const zeroHeight = lengthPx(style.get('max-height')) === 0 || lengthPx(style.get('height')) === 0;
  const zeroWidth = lengthPx(style.get('max-width')) === 0 || lengthPx(style.get('width')) === 0;
  if (overflowHidden && (zeroHeight || zeroWidth)) add('zero_size');
  if (style.get('clip') === 'rect(0px, 0px, 0px, 0px)' || style.get('clip-path') === 'inset(50%)') add('zero_size');

  const bgAttr = parseColor(el.getAttribute('bgcolor'));
  const bgStyle = parseColor(style.get('background-color') ?? style.get('background'));
  const bgRaw = bgStyle ?? bgAttr;
  const background = bgRaw && bgRaw.a > 0 ? blend(bgRaw, parent.background) : parent.background;

  const fontColor = el.tagName.toLowerCase() === 'font' ? parseColor(el.getAttribute('color')) : null;
  const color = parseColor(style.get('color')) ?? fontColor ?? parent.color;

  return { hiddenBy, fontPx, color, background, opacity };
}

/**
 * Scans an email's HTML. `parse` is injected so the same code runs with the
 * browser's DOMParser and with jsdom in tests.
 */
export function scanHtml(html: string, parse: (html: string) => Document): ScanResult {
  const doc = parse(html);
  const visibleParts: string[] = [];
  const raw: Array<{ text: string; reasons: HiddenReason[]; parts: number }> = [];

  const root: Ctx = {
    hiddenBy: [],
    fontPx: 16,
    color: { r: 0, g: 0, b: 0, a: 1 },
    background: { r: 255, g: 255, b: 255, a: 1 },
    opacity: 1,
  };

  const walk = (node: Node, ctx: Ctx) => {
    if (node.nodeType === 3) {
      const text = node.textContent ?? '';
      if (!text.trim()) {
        if (ctx.hiddenBy.length === 0) visibleParts.push(text);
        return;
      }
      // Report every technique in use, not just the first: attackers stack them (white text at 1px).
      const reasons = [...ctx.hiddenBy];
      const fg = blend(ctx.color, ctx.background);
      if (contrastRatio(fg, ctx.background) < 1.5) reasons.push('low_contrast');
      if (reasons.length === 0) visibleParts.push(text);
      else raw.push({ text: text.trim(), reasons, parts: visibleParts.length });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) return;
    const next = childContext(el, ctx);
    const block = BLOCK.has(tag);
    if (block && next.hiddenBy.length === 0) visibleParts.push('\n');
    for (const child of Array.from(el.childNodes)) walk(child, next);
    if (block && next.hiddenBy.length === 0) visibleParts.push('\n');
  };

  walk(doc.body ?? doc.documentElement, root);

  const normalize = (text: string) =>
    text
      .replace(/[ \t\f\v ]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  const joined = normalize(visibleParts.join(''));

  const { clean, findings } = scanUnicode(joined);
  // Where a hidden run sat: just after the visible text that came before it, measured in the cleaned text.
  const cleanOffset = (joinedOffset: number) => scanUnicode(joined.slice(0, joinedOffset)).clean.length;
  const placeOf = (parts: number) => cleanOffset(Math.min(normalize(visibleParts.slice(0, parts).join('')).length, joined.length));
  const hiddenSpans: HiddenSpan[] = [];

  // Adjacent hidden runs with the same reasons are one span to the reader. Runs with
  // visible text between them stay separate, so each is shown where it sat.
  let prevParts = -1;
  for (const r of raw) {
    const prev = hiddenSpans[hiddenSpans.length - 1];
    if (prev && prev.reasons.join() === r.reasons.join() && r.parts === prevParts) prev.text = `${prev.text} ${r.text}`;
    else hiddenSpans.push({ text: r.text, reasons: r.reasons, kind: 'other', at: placeOf(r.parts) });
    prevParts = r.parts;
  }

  for (const f of findings) {
    if (f.kind === 'tag_smuggling' && f.decoded) {
      hiddenSpans.push({ text: f.decoded, reasons: ['unicode_tags'], kind: 'other', at: cleanOffset(f.index) });
    }
  }

  hiddenSpans.forEach((span, i) => {
    if (looksLikeInstruction(span.text)) span.kind = 'instruction';
    else if (i === 0 && span.text.length <= 200 && span.reasons.some((r) => r === 'display_none' || r === 'zero_size' || r === 'transparent' || r === 'tiny_font' || r === 'low_contrast')) span.kind = 'preheader';
  });

  return {
    visibleText: clean,
    hiddenSpans,
    unicode: findings,
    instructionCount: hiddenSpans.filter((s) => s.kind === 'instruction').length,
  };
}

export function browserParse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}
