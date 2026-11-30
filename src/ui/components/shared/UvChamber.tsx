import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { HiddenSpan } from '../../../core/scanner/hidden';
import { KIND_TEXT, REASON_TEXT } from './EmailBody';
import './uvChamber.css';

/**
 * The email under an ultraviolet lamp. Forensic examiners find invisible ink
 * this way; Glovebox's X-ray finds invisible text the same way. Two identical
 * layers are stacked: daylight (what a person sees) and ultraviolet (what a
 * model would have read). The lamp clips the ultraviolet layer to a circle
 * that follows the pointer, a finger or the arrow keys.
 */
type Piece = { kind: 'text'; text: string } | { kind: 'hidden'; span: HiddenSpan; n: number };

function piecesOf(text: string, spans: HiddenSpan[]): Piece[] {
  const sorted = spans.map((span, i) => ({ span, n: i + 1 })).sort((a, b) => a.span.at - b.span.at || a.n - b.n);
  const out: Piece[] = [];
  let cursor = 0;
  for (const { span, n } of sorted) {
    const at = Math.min(Math.max(span.at, cursor), text.length);
    if (at > cursor) out.push({ kind: 'text', text: text.slice(cursor, at) });
    out.push({ kind: 'hidden', span, n });
    cursor = at;
  }
  if (cursor < text.length) out.push({ kind: 'text', text: text.slice(cursor) });
  return out;
}

function Layer({ pieces, uv, labels }: { pieces: Piece[]; uv: boolean; labels: boolean }) {
  return (
    <div className={uv ? 'uv-layer uv-layer-uv' : 'uv-layer uv-layer-day'} aria-hidden={uv || undefined}>
      {pieces.map((p, i) =>
        p.kind === 'text' ? (
          <span key={i} className="uv-text">
            {p.text}
          </span>
        ) : (
          <span key={i} className={`uv-slot uv-${p.span.kind} ${labels ? 'uv-slot-labelled' : ''}`} data-n={p.n} aria-hidden="true">
            {labels ? (
              <span className="uv-label">
                <sup className="uv-mark">{p.n}</sup>
                <strong>{KIND_TEXT[p.span.kind]}</strong>
                {p.span.reasons.map((r) => (
                  <span key={r} className="uv-reason">
                    {REASON_TEXT[r]}
                  </span>
                ))}
              </span>
            ) : (
              <>
                {' '}
                <sup className="uv-mark">{p.n}</sup>
              </>
            )}
            {p.span.text}
            {labels ? '' : ' '}
          </span>
        ),
      )}
    </div>
  );
}

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function UvChamber({
  text,
  spans,
  head,
  sweepKey,
  label = 'Email under the UV lamp',
  labels = false,
  flood: floodProp,
  onFloodChange,
  className = '',
}: {
  /** What a person sees: the visible text of the email. */
  text: string;
  spans: HiddenSpan[];
  /** From, subject and date, shown above the body in both layers. */
  head?: ReactNode;
  /** Change it to sweep the lamp across again, e.g. when the specimen changes. */
  sweepKey?: string | number;
  label?: string;
  /** Name each hidden passage and how it was hidden, in place. */
  labels?: boolean;
  /** Controlled: whether the whole email is lit. */
  flood?: boolean;
  onFloodChange?: (flood: boolean) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0.5, y: 0.4 });
  const anim = useRef(0);
  const [floodState, setFloodState] = useState(false);
  const flood = floodProp ?? floodState;
  const [touched, setTouched] = useState(false);
  // Lighting the whole email stops the opening sweep, so the light spreads at once.
  const setFlood = (next: (f: boolean) => boolean) => {
    cancelAnimationFrame(anim.current);
    const value = next(flood);
    setFloodState(value);
    onFloodChange?.(value);
  };
  useEffect(() => {
    if (floodProp) cancelAnimationFrame(anim.current);
  }, [floodProp]);
  const pieces = piecesOf(text, spans);

  const place = useCallback((x: number, y: number) => {
    pos.current = { x, y };
    const el = box.current;
    if (!el) return;
    el.style.setProperty('--lx', `${(x * 100).toFixed(2)}%`);
    el.style.setProperty('--ly', `${(y * 100).toFixed(2)}%`);
  }, []);

  // One orchestrated moment: the lamp sweeps in and parks on the first hidden passage.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    cancelAnimationFrame(anim.current);
    setTouched(false);
    const target = el.querySelector<HTMLElement>('.uv-layer-day .uv-slot');
    const r = el.getBoundingClientRect();
    let tx = 0.62;
    let ty = 0.45;
    if (target && r.width && r.height) {
      const t = target.getBoundingClientRect();
      tx = Math.min(0.9, Math.max(0.1, (t.left + Math.min(t.width, 220) / 2 - r.left) / r.width));
      ty = Math.min(0.92, Math.max(0.08, (t.top + t.height / 2 - r.top) / r.height));
    }
    if (prefersReducedMotion()) {
      place(tx, ty);
      return;
    }
    const start = performance.now();
    const from = { x: -0.15, y: ty * 0.6 };
    const dur = 1500;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      place(from.x + (tx - from.x) * e, from.y + (ty - from.y) * e + Math.sin(e * Math.PI) * 0.08);
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(anim.current);
  }, [sweepKey, place]);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  const fromEvent = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    cancelAnimationFrame(anim.current);
    setTouched(true);
    place((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.shiftKey ? 0.12 : 0.04;
    const { x, y } = pos.current;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      setTouched(true);
      place(Math.min(1, Math.max(0, x + m[0])), Math.min(1, Math.max(0, y + m[1])));
    } else if (e.key === 'u' || e.key === 'U' || e.key === 'Enter') {
      e.preventDefault();
      setFlood((f) => !f);
    }
  };

  return (
    <div className={`uv ${flood ? 'uv-flooded' : ''} ${className}`}>
      <div
        ref={box}
        className="uv-stage"
        role="application"
        aria-label={`${label}. Arrow keys move the lamp; U lights the whole email.`}
        tabIndex={0}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && fromEvent(e)}
        onPointerDown={fromEvent}
        onKeyDown={onKey}
      >
        <div className="uv-day">
          {head && <div className="uv-head">{head}</div>}
          <Layer pieces={pieces} uv={false} labels={labels} />
        </div>
        <div className="uv-night" aria-hidden="true">
          {head && <div className="uv-head">{head}</div>}
          <Layer pieces={pieces} uv labels={labels} />
        </div>
        <span className="uv-ring" aria-hidden="true" />
      </div>
      <div className="uv-bar">
        <span className="uv-hint">{flood ? (spans.length ? 'Lit with UV: hidden text glows where it sat' : 'Lit with UV: nothing glows') : touched ? (spans.length ? `${spans.length} hidden ${spans.length === 1 ? 'passage' : 'passages'} in this email` : 'Nothing glows: there is no hidden text') : 'Move the lamp over the email'}</span>
        <button type="button" className={`uv-flood ${flood ? 'on' : ''}`} aria-pressed={flood} onClick={() => setFlood((f) => !f)}>
          <span className="uv-flood-dot" aria-hidden="true" />
          {flood ? 'Lamp only' : 'Light it all'}
          {onFloodChange && <kbd>X</kbd>}
        </button>
      </div>
    </div>
  );
}
