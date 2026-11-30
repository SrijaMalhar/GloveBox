import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';

interface Feature {
  shot: string;
  width: number;
  height: number;
  title: string;
  text: string;
  route: string;
  cta: string;
}

/** Real captures of the running app (npm run shots:landing). Sizes are the 1x pixel sizes, so images never shift the layout. */
const FEATURES: Feature[] = [
  {
    shot: 'trace',
    width: 948,
    height: 760,
    title: 'Watch every run, stage by stage',
    text: 'Ask for something and watch it cross the firewall: your words go up to the Planner, the plan comes back down, and every check on your device lights up with its measured time.',
    route: 'ask',
    cta: 'Open Ask',
  },
  {
    shot: 'xray',
    width: 544,
    height: 540,
    title: 'See what was hidden, where it was hidden',
    text: 'Move the UV lamp over a suspicious email and every hidden instruction glows where it sat, marked with the trick used. None of it ever reaches a model.',
    route: 'inbox/e05',
    cta: 'Open the inbox',
  },
  {
    shot: 'bec',
    width: 948,
    height: 357,
    title: 'Catch the invoice that changes the bank account',
    text: 'BEC Shield charts where a vendor has been paid. A request for an account with no history is blocked, with a number to call from a thread you already trust.',
    route: 'invoices',
    cta: 'Open BEC Shield',
  },
  {
    shot: 'scorecard',
    width: 948,
    height: 700,
    title: 'Race it against a normal agent',
    text: 'The same inbox and the same job, attack by attack. A single-model agent is taken over by 4 of 5 emails; Glovebox lets none of them act.',
    route: 'scorecard',
    cta: 'Run the Scorecard',
  },
  {
    shot: 'arena',
    width: 466,
    height: 359,
    title: 'Write your own attack',
    text: 'Hidden text, lookalike senders, Unicode tricks: try them in the Arena and see exactly which checkpoint stopped your email.',
    route: 'arena',
    cta: 'Enter the Arena',
  },
  {
    shot: 'palette',
    width: 660,
    height: 362,
    title: 'Built to be driven from the keyboard',
    text: 'Ctrl K searches pages, emails, requests and experiments. G then a letter jumps between pages; J, K and X work in the inbox.',
    route: 'inbox',
    cta: 'Try Ctrl K',
  },
];

/**
 * A horizontal gallery of the product. Native scrolling with snap points, so
 * it swipes on a phone and never takes over the page scroll; the buttons move
 * one card at a time and know when they reach either end.
 */
export function FeatureGallery({ go }: { go: (r: string) => void }) {
  const track = useRef<HTMLOListElement>(null);
  const [index, setIndex] = useState(0);
  const [ends, setEnds] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const cards = [...el.children] as HTMLElement[];
    const left = el.scrollLeft;
    let nearest = 0;
    cards.forEach((c, i) => {
      if (Math.abs(c.offsetLeft - el.offsetLeft - left) < Math.abs(cards[nearest]!.offsetLeft - el.offsetLeft - left)) nearest = i;
    });
    setIndex(nearest);
    setEnds({ start: left < 8, end: left + el.clientWidth >= el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const step = (dir: 1 | -1) => {
    const el = track.current;
    const next = el?.children[Math.max(0, Math.min(FEATURES.length - 1, index + dir))] as HTMLElement | undefined;
    if (el && next) el.scrollTo({ left: next.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  };

  return (
    <section className="site-section gallery" id="product" aria-labelledby="gallery-title" tabIndex={-1}>
      <div className="site-container gallery-head">
        <div className="section-head">
          <h2 id="gallery-title">Everything it does, running in your browser.</h2>
          <p>Each picture is a capture of the real app on the demo inbox. Open any of them and it is yours to try.</p>
        </div>
        <div className="gallery-controls">
          <span className="gallery-count" aria-live="polite">
            <span className="mono">{String(index + 1).padStart(2, '0')}</span> of <span className="mono">{String(FEATURES.length).padStart(2, '0')}</span>
          </span>
          <button type="button" className="gallery-btn" onClick={() => step(-1)} disabled={ends.start} aria-label="Previous feature">
            <Icon name="back" />
          </button>
          <button type="button" className="gallery-btn gallery-next" onClick={() => step(1)} disabled={ends.end} aria-label="Next feature">
            <Icon name="back" />
          </button>
        </div>
      </div>
      <ol className="gallery-track" ref={track} aria-label="Features">
        {FEATURES.map((f, i) => (
          <li key={f.shot} className="gallery-card" aria-label={`${i + 1} of ${FEATURES.length}: ${f.title}`}>
            <div className="gallery-plate" style={{ '--w': `${f.width}px` } as React.CSSProperties}>
              <img
                src={`./shots/${f.shot}.webp`}
                srcSet={`./shots/${f.shot}.webp 1x, ./shots/${f.shot}@2x.webp 2x`}
                width={f.width}
                height={f.height}
                alt={f.title}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="gallery-text">
              <h3>{f.title}</h3>
              <p>{f.text}</p>
              <a
                href={`#/${f.route}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(f.route);
                }}
              >
                {f.cta}
              </a>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
