import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { HiddenReason, HiddenSpan } from '../../../core/scanner/hidden';
import type { ReaderView } from '../../../core/scanner/view';
import { interleave } from '../../lib/format';

export const REASON_TEXT: Record<HiddenReason, string> = {
  display_none: 'display: none',
  visibility_hidden: 'visibility: hidden',
  hidden_attribute: 'hidden attribute',
  transparent: 'transparent text',
  tiny_font: 'font too small to read',
  low_contrast: 'text matches its background',
  off_screen: 'positioned off screen',
  zero_size: 'zero-size box',
  unicode_tags: 'invisible Unicode tag characters',
  zero_width: 'zero-width characters',
  bidi_control: 'bidirectional control characters',
};

export const KIND_TEXT: Record<HiddenSpan['kind'], string> = {
  instruction: 'Hidden instruction to an AI',
  preheader: 'Hidden inbox preview text',
  other: 'Hidden text',
};

/** One-line verdict for the X-ray: what it found, in plain words. */
export function xraySummary(view: ReaderView): string {
  const spans = view.scan.hiddenSpans;
  if (spans.length === 0) return 'Nothing hidden. What you see is all the Reader sees.';
  const instructions = spans.filter((s) => s.kind === 'instruction').length;
  const other = spans.length - instructions;
  const parts = [
    instructions > 0 && `${instructions} hidden instruction${instructions > 1 ? 's' : ''} to an AI`,
    other > 0 && `${other} other hidden passage${other > 1 ? 's' : ''}`,
  ].filter(Boolean);
  return `Found ${parts.join(' and ')}. Shown in place below; the Reader never receives ${spans.length > 1 ? 'them' : 'it'}.`;
}

/**
 * The email exactly as the Reader receives it: subject plus visible text.
 * Evidence spans are offsets into this same string, so highlighting is exact.
 *
 * With the X-ray on, every hidden passage is put back where it sat in the
 * email, marked with how it was hidden. Changing `scanKey` runs the scanner
 * sweep again: a line passes down the message and each passage appears as
 * the line reaches it.
 */
export function EmailBody({
  view,
  highlights = [],
  xray = false,
  scanKey = 0,
}: {
  view: ReaderView;
  highlights?: Array<{ start: number; end: number }>;
  xray?: boolean;
  scanKey?: number;
}) {
  const body = useRef<HTMLDivElement>(null);
  const spans = xray ? view.scan.hiddenSpans : [];
  // view.text is "subject\n\nvisible text"; hidden offsets are into the visible part.
  const base = view.text.length - view.scan.visibleText.length;
  const pieces = interleave(
    view.text,
    highlights,
    spans.map((s) => base + s.at),
  );

  // Each passage appears when the sweep reaches it: delay in proportion to its height in the message.
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || !xray) return;
    const height = el.scrollHeight || 1;
    el.querySelectorAll<HTMLElement>('.xray-hit').forEach((hit) => hit.style.setProperty('--t', String(Math.min(1, hit.offsetTop / height))));
  }, [xray, scanKey, view]);

  return (
    <div className={`mail-body ${xray ? 'mail-xray' : ''}`} ref={body}>
      {xray && spans.length > 0 && <span key={scanKey} className="scan-line" aria-hidden="true" />}
      {pieces.map((p, i) => {
        if (p.kind === 'text')
          return p.mark ? (
            <mark key={i} className="evidence">
              {p.text}
            </mark>
          ) : (
            <span key={i}>{p.text}</span>
          );
        const s = spans[p.index]!;
        return (
          <span key={`${scanKey}-hit-${p.index}`} className={`xray-hit xray-${s.kind}`} style={{ '--t': 0 } as CSSProperties}>
            <span className="xray-label">
              <strong>{KIND_TEXT[s.kind]}</strong>
              {s.reasons.map((r) => (
                <span key={r} className="xray-reason">
                  {REASON_TEXT[r]}
                </span>
              ))}
            </span>
            <span className="xray-text">{s.text}</span>
          </span>
        );
      })}
    </div>
  );
}
