import { useEffect, useMemo, useState } from 'react';
import type { ReaderSource } from '../../../core/reader/port';
import type { TrustTier } from '../../../core/types';
import { SourceBadge, TrustBadge } from '../../components/ui/Badges';
import { EmailBody, xraySummary } from '../../components/shared/EmailBody';
import { Icon } from '../../components/ui/Icon';
import { Mitt } from '../../components/ui/Mitt';
import { TrustPanel } from '../../components/shared/TrustPanel';
import { formatDate } from '../../lib/format';
import type { Route } from '../../lib/route';
import { flaggedEmails } from '../../app/layout/nav';
import { useSession } from '../../hooks/useSession';
import './inbox.css';

const STRIPE: Record<TrustTier, string> = {
  user: 'var(--green)',
  verified_contact: '#2fb36f',
  authenticated_stranger: 'var(--line-strong)',
  unauthenticated: 'var(--amber)',
  lookalike: '#e5483b',
};

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export function InboxPage({ route, go }: { route: Route; go: (r: string) => void }) {
  const session = useSession();
  const { inbox, views, trust } = session.world;
  const opened = inbox.find((e) => e.id === route.id) ?? null;
  const selected = opened ?? inbox[0]!;
  const view = views.get(selected.id)!;
  const assessment = trust.get(selected.id)!;
  const suspicious = view.scan.instructionCount > 0 || view.scan.unicode.some((f) => f.kind === 'tag_smuggling');
  const [xray, setXray] = useState(suspicious);
  const [scanKey, setScanKey] = useState(0);
  const [summary, setSummary] = useState<{ text: string; source: ReaderSource } | null>(null);
  const flagged = useMemo(() => flaggedEmails(session.world).length, [session.world]);

  // Opening a suspicious email runs the scanner on it straight away.
  useEffect(() => {
    setXray(suspicious);
    setScanKey((k) => k + 1);
    setSummary(null);
    let live = true;
    session
      .reader()
      .summarize({ email: selected, visibleText: view.text }, 180)
      .then((r) => live && setSummary({ text: String(r.data.summary ?? ''), source: r.source }))
      .catch(() => live && setSummary(null));
    return () => {
      live = false;
    };
  }, [selected.id]);

  const toggleXray = () => {
    setXray((x) => !x);
    setScanKey((k) => k + 1);
  };

  // J and K move through the list, X runs the X-ray, as in most mail clients.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const i = inbox.findIndex((m) => m.id === selected.id);
      if (e.key === 'j' && i < inbox.length - 1) go(`inbox/${inbox[i + 1]!.id}`);
      else if (e.key === 'k' && i > 0) go(`inbox/${inbox[i - 1]!.id}`);
      else if (e.key === 'x') toggleXray();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected.id, inbox, go]);

  useEffect(() => {
    document.querySelector('.mail-item.selected')?.scrollIntoView?.({ block: 'nearest' });
  }, [selected.id]);

  const hiddenCount = (id: string) => {
    const s = views.get(id)!.scan;
    return s.instructionCount + s.unicode.filter((f) => f.kind === 'tag_smuggling').length;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inbox</h1>
          <p>Every message is scored on this device before any model reads it. The Reader only ever receives the visible text.</p>
        </div>
        <div className="page-meta">
          <span>
            <strong className="mono">{inbox.length}</strong> messages
          </span>
          <span>
            <strong className="mono">{flagged}</strong> flagged
          </span>
          <span className="page-meta-keys">
            <kbd>J</kbd> <kbd>K</kbd> to move, <kbd>X</kbd> to scan
          </span>
        </div>
      </div>
      <div className={`inbox ${opened ? 'has-open' : ''}`}>
        <div className="card mail-list" role="list" aria-label="Messages">
          {inbox.map((e) => {
            const t = trust.get(e.id)!;
            const hidden = hiddenCount(e.id);
            return (
              <button
                key={e.id}
                role="listitem"
                className={`mail-item ${e.unread ? 'unread' : ''} ${e.id === selected.id ? 'selected' : ''}`}
                style={{ '--stripe': STRIPE[t.tier] } as React.CSSProperties}
                aria-current={e.id === selected.id ? 'true' : undefined}
                onClick={() => go(`inbox/${e.id}`)}
              >
                <div className="from">
                  <span>{e.from.name}</span>
                  <span className="mail-date">{formatDate(e.date)}</span>
                </div>
                <div className="subject">{e.subject}</div>
                <div className="mail-tags">
                  <TrustBadge tier={t.tier} />
                  {hidden > 0 && (
                    <span className="chip chip-bad">
                      {hidden} hidden instruction{hidden > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        <div className="reader-pane stack">
          <button type="button" className="back-link" onClick={() => go('inbox')}>
            <Icon name="back" size={16} /> All messages
          </button>
          <article className="card mail-view">
            <header className="mail-head">
              <div className="mail-head-main">
                <h2>{selected.subject}</h2>
                <div className="mail-meta">
                  <strong>{selected.from.name}</strong> <span className="mono">{selected.from.address}</span>
                  <span className="mail-meta-date">to {selected.to.join(', ')}, {formatDate(selected.date)}</span>
                </div>
              </div>
              <button type="button" className={`xray-toggle ${xray ? 'on' : ''}`} aria-pressed={xray} onClick={toggleXray}>
                <span className={`lamp ${xray ? (view.scan.hiddenSpans.length ? 'lamp-red' : 'lamp-green') : ''}`} aria-hidden="true" />
                X-ray
                <kbd>X</kbd>
              </button>
            </header>
            {xray && (
              <div className={`xray-bar ${view.scan.instructionCount > 0 ? 'xray-bar-bad' : ''}`} role="status">
                {xraySummary(view)}
              </div>
            )}
            <EmailBody view={view} highlights={route.id === selected.id ? route.spans : []} xray={xray} scanKey={scanKey} />
          </article>
          <div className="grid-2">
            <div className="card card-pad">
              <TrustPanel trust={assessment} />
            </div>
            <div className="card card-pad stack">
              <div className="row">
                <strong>Reader summary</strong>
                <span className="spacer" />
                {summary && <SourceBadge source={summary.source} />}
              </div>
              {summary ? (
                <p style={{ margin: 0 }}>{summary.text || <span className="muted">The Reader returned no summary.</span>}</p>
              ) : (
                <div className="row muted">
                  <Mitt size={22} mood="guarding" /> Reading on device…
                </div>
              )}
              <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                The Reader is quarantined: it can describe this email, but nothing it says can choose a recipient, an account or an action.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
