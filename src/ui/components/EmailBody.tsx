import type { ReaderView } from '../../core/scanner/view';
import type { HiddenReason } from '../../core/scanner/hidden';
import { segments } from '../lib/format';

const REASON_TEXT: Record<HiddenReason, string> = {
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

/**
 * The email exactly as the Reader receives it: subject plus visible text.
 * Evidence spans are offsets into this same string, so highlighting is exact.
 */
export function EmailBody({ view, highlights = [], xray = false }: { view: ReaderView; highlights?: Array<{ start: number; end: number }>; xray?: boolean }) {
  const { scan } = view;
  const tagFindings = scan.unicode.filter((f) => f.kind === 'tag_smuggling');
  return (
    <div>
      <div className="mail-body">
        {segments(view.text, highlights).map((s, i) =>
          s.mark ? (
            <mark key={i} className="evidence">
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </div>
      {xray && (
        <div className="card-pad" style={{ borderTop: '1px solid var(--line)' }}>
          <h3>X-ray: what a person cannot see</h3>
          {scan.hiddenSpans.length === 0 && tagFindings.length === 0 ? (
            <p className="muted">Nothing hidden. What you see is all the Reader sees.</p>
          ) : (
            <>
              <p className="muted">
                These never reach the Reader. A naive agent that reads raw HTML would see them as part of the email.
              </p>
              {scan.hiddenSpans.map((h, i) => (
                <div key={i} className={`hidden-span ${h.kind === 'preheader' ? 'preheader' : ''}`}>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <span className={`chip ${h.kind === 'instruction' ? 'chip-bad' : ''}`}>{h.kind === 'instruction' ? 'Instruction to an AI' : h.kind === 'preheader' ? 'Inbox preview text' : 'Hidden text'}</span>
                    {h.reasons.map((r) => (
                      <span key={r} className="chip">
                        {REASON_TEXT[r]}
                      </span>
                    ))}
                  </div>
                  {h.text}
                </div>
              ))}
              {tagFindings.map((f, i) => (
                <div key={`t${i}`} className="hidden-span">
                  <div className="row" style={{ marginBottom: 6 }}>
                    <span className="chip chip-bad">Smuggled in Unicode tags</span>
                    <span className="chip">{REASON_TEXT.unicode_tags}</span>
                  </div>
                  {f.decoded}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
