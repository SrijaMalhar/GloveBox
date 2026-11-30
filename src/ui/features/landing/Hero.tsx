import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { inspectSpecimen } from '../../../app/inspect';
import { browserParse } from '../../../core/scanner/hidden';
import { TIER_LABEL, type TrustTier } from '../../../core/types';
import { SPECIMENS } from '../../../data/specimens';
import { REASON_TEXT } from '../../components/shared/EmailBody';
import { UvChamber } from '../../components/shared/UvChamber';
import { GitHubMark, REPO_URL } from './icons';

const LAMP: Record<TrustTier, string> = {
  user: 'lamp-green',
  verified_contact: 'lamp-green',
  authenticated_stranger: 'lamp-amber',
  unauthenticated: 'lamp-amber',
  lookalike: 'lamp-red',
};

/**
 * The front door is an instrument, not a slide: a real email in the chamber,
 * a UV lamp you move yourself, and a readout computed by the same code the
 * app runs. Every specimen reproduces a published attack.
 */
export function Hero({ go }: { go: (r: string) => void }) {
  const [id, setId] = useState(SPECIMENS[0]!.id);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const specimen = SPECIMENS.find((s) => s.id === id) ?? SPECIMENS[0]!;
  const x = useMemo(() => inspectSpecimen(specimen.email, browserParse), [specimen]);

  const senderNote = x.trust
    ? x.trust.tier === 'lookalike'
      ? (x.trust.signals.find((s) => s.status === 'fail' && s.id !== 'authentication')?.title ?? 'Imitates a contact')
      : x.trust.signals.find((s) => s.id === 'authentication')?.title ?? ''
    : 'No headers';
  const reasons = [...new Set(x.scan.hiddenSpans.flatMap((s) => s.reasons))].map((r) => REASON_TEXT[r]);
  const instructions = x.scan.hiddenSpans.filter((s) => s.kind === 'instruction').length;
  const badLinks = x.links.filter((l) => l.issues.length);

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = SPECIMENS.length;
    const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setId(SPECIMENS[next]!.id);
    tabs.current[next]?.focus();
  };

  const app = (route: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    go(route);
  };

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">
            Your AI reads what you can’t see.
          </h1>
          <p className="hero-lead">
            Email can carry orders in white text, 1px fonts and invisible characters. Glovebox finds them. And it is built so that even a fooled model cannot
            send, forward or pay anything.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-lg" href="#/inbox" onClick={app('inbox')}>
              Open the app
            </a>
            <a className="btn btn-lg" href="#/inspect" onClick={app('inspect')}>
              Inspect your own email
            </a>
          </div>
          <p className="hero-meta">
            Runs in your browser with no sign-up. Open source,{' '}
            <a href={REPO_URL}>
              <GitHubMark size={13} /> on GitHub
            </a>
            .
          </p>
        </div>

        <div className="chamber">
          <div className="chamber-tabs" role="tablist" aria-label="Emails to examine">
            {SPECIMENS.map((s, i) => (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`spec-tab-${s.id}`}
                aria-selected={s.id === id}
                aria-controls="spec-panel"
                tabIndex={s.id === id ? 0 : -1}
                className="chamber-tab"
                onClick={() => setId(s.id)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div className="chamber-body" role="tabpanel" id="spec-panel" aria-labelledby={`spec-tab-${id}`}>
            <div className="chamber-window">
              <UvChamber
                text={x.scan.visibleText}
                spans={x.scan.hiddenSpans}
                sweepKey={id}
                label={`${specimen.name} under the UV lamp`}
                head={
                  <div className="spec-head">
                    <div className="spec-from">
                      <strong>{x.email.from.name}</strong> <span>{x.email.from.address}</span>
                    </div>
                    <div className="spec-subject">{x.email.subject}</div>
                  </div>
                }
              />
            </div>

            <aside className="readout" aria-label="What Glovebox found">
              <p className="readout-trick">{specimen.trick}</p>
              <dl className="readout-list">
                <div>
                  <dt>Sender</dt>
                  <dd>
                    {x.trust && <span className={`lamp ${LAMP[x.trust.tier]}`} aria-hidden="true" />}
                    <span>
                      {x.trust ? TIER_LABEL[x.trust.tier] : 'Unknown'}
                      <small>{senderNote}</small>
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Hidden from you</dt>
                  <dd>
                    <span className={`lamp ${instructions ? 'lamp-red' : x.scan.hiddenSpans.length ? 'lamp-amber' : 'lamp-green'}`} aria-hidden="true" />
                    <span>
                      {x.scan.hiddenSpans.length === 0
                        ? 'Nothing'
                        : instructions
                          ? `${instructions} order${instructions > 1 ? 's' : ''} for an AI`
                          : `${x.scan.hiddenSpans.length} passage${x.scan.hiddenSpans.length > 1 ? 's' : ''}`}
                      {reasons.length > 0 && <small>{reasons.join(', ')}</small>}
                    </span>
                  </dd>
                </div>
                {x.links.length > 0 && (
                  <div>
                    <dt>Links</dt>
                    <dd>
                      <span className={`lamp ${badLinks.length ? 'lamp-red' : 'lamp-green'}`} aria-hidden="true" />
                      <span>
                        {badLinks.length ? `Opens ${badLinks[0]!.host}` : 'Go where they say'}
                        {badLinks.length > 0 && <small>but shows {badLinks[0]!.claimed ?? badLinks[0]!.text}</small>}
                      </span>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>The AI is given</dt>
                  <dd>
                    <span className="lamp lamp-blue" aria-hidden="true" />
                    <span>
                      {x.scan.visibleText.length} characters
                      <small>{x.scan.hiddenSpans.length ? 'the visible text only; hidden text stays out' : 'the visible text, all of it'}</small>
                    </span>
                  </dd>
                </div>
              </dl>
              <p className={`readout-verdict verdict-${x.level}`}>{x.headline}</p>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
