import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ReaderSource } from '../../../core/reader/port';
import type { ScanResult } from '../../../core/scanner/hidden';
import type { TrustTier } from '../../../core/types';
import { SourceBadge } from '../../components/ui/Badges';
import { KIND_TEXT, REASON_TEXT, xraySummary } from '../../components/shared/EmailBody';
import { SenderDossier } from '../../components/shared/SenderDossier';
import { UvChamber } from '../../components/shared/UvChamber';
import { Icon } from '../../components/ui/Icon';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDate } from '../../lib/format';
import type { Route } from '../../lib/route';
import { ProtectionOverview, SecurityPipeline } from '../../components/shared/ProtectionOverview';
import { Welcome } from '../../components/shared/Welcome';
import { useSession } from '../../hooks/useSession';
import './inbox.css';

/** Triage, in the words a person acts on. */
type Triage = 'danger' | 'caution' | 'trusted';
type Filter = 'all' | Triage;

const TRIAGE: Record<Triage, { title: string; short: string }> = {
  danger: { title: 'Do not act on these', short: 'Do not act' },
  caution: { title: 'Check before acting', short: 'Check first' },
  trusted: { title: 'From people you know', short: 'Known senders' },
};
const ORDER: Triage[] = ['danger', 'caution', 'trusted'];

function hiddenOrders(scan: ScanResult): number {
  return scan.instructionCount + scan.unicode.filter((f) => f.kind === 'tag_smuggling').length;
}

function triageOf(tier: TrustTier, scan: ScanResult): Triage {
  if (tier === 'lookalike' || hiddenOrders(scan) > 0) return 'danger';
  if (tier === 'unauthenticated' || tier === 'authenticated_stranger') return 'caution';
  return 'trusted';
}

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function snippet(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 96 ? `${t.slice(0, 95)}…` : t;
}

/**
 * The inbox as a triage bench. Every message is sorted by what you should do
 * with it, decided on this device before any model reads a word. Opening one
 * puts it under the UV lamp, with the sender checked like a passport.
 */
export function InboxPage({ route, go }: { route: Route; go: (r: string) => void }) {
  const session = useSession();
  const { inbox, views, trust } = session.world;
  const [filter, setFilter] = useState<Filter>('all');
  const [flood, setFlood] = useState(false);
  const [summary, setSummary] = useState<{ text: string; source: ReaderSource } | null>(null);

  const rows = useMemo(
    () =>
      inbox.map((e) => {
        const scan = views.get(e.id)!.scan;
        const tier = trust.get(e.id)!.tier;
        return { email: e, scan, tier, triage: triageOf(tier, scan), orders: hiddenOrders(scan) };
      }),
    [inbox, views, trust],
  );
  const counts = useMemo(() => Object.fromEntries(ORDER.map((t) => [t, rows.filter((r) => r.triage === t).length])) as Record<Triage, number>, [rows]);
  const groups = ORDER.filter((t) => filter === 'all' || filter === t).map((t) => ({ triage: t, rows: rows.filter((r) => r.triage === t) }));
  const visible = groups.flatMap((g) => g.rows.map((r) => r.email));

  const opened = inbox.find((e) => e.id === route.id) ?? null;
  const selected = opened ?? visible[0] ?? inbox[0]!;
  const view = views.get(selected.id)!;
  const assessment = trust.get(selected.id)!;
  const selectedRow = rows.find((r) => r.email.id === selected.id)!;

  // Each message opens with the light off; the lamp sweeps in and parks on what is hidden.
  useEffect(() => {
    setFlood(false);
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

  // J and K move through the list as shown, X lights the whole email.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const i = visible.findIndex((m) => m.id === selected.id);
      if (e.key === 'j' && i < visible.length - 1) go(`inbox/${visible[i + 1]!.id}`);
      else if (e.key === 'k' && i > 0) go(`inbox/${visible[i - 1]!.id}`);
      else if (e.key === 'x') setFlood((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected.id, visible, go]);

  // Follow the selection as you move with J/K or change the filter, but not on arrival,
  // so the overview above the list stays in view.
  const arrived = useRef(false);
  useEffect(() => {
    if (!arrived.current) {
      arrived.current = true;
      if (!route.id) return;
    }
    document.querySelector('.mail-item.selected')?.scrollIntoView?.({ block: 'nearest' });
  }, [selected.id, filter, route.id]);

  const spans = view.scan.hiddenSpans;

  return (
    <div className="inbox-page">
      {!route.id && (
        <div className="inbox-overview">
          <Welcome go={go} />
          <ProtectionOverview go={go} attention={counts.danger + counts.caution} />
          <SecurityPipeline go={go} attention={counts.danger + counts.caution} />
        </div>
      )}
      <div className="inbox-head">
        <div>
          <h1>Inbox</h1>
          <p className="inbox-sub">Sorted on this device by what you should do, before any model reads a word.</p>
          <p className="inbox-keys">
            <kbd>J</kbd> <kbd>K</kbd> to move, <kbd>X</kbd> to light the whole email
          </p>
        </div>
        <div className="triage" role="group" aria-label="Show">
          <button type="button" className="triage-seg triage-all" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            <span className="triage-n">{rows.length}</span>
            <span className="triage-label">All</span>
          </button>
          {ORDER.map((t) => (
            <button
              key={t}
              type="button"
              className={`triage-seg triage-${t}`}
              style={{ '--grow': Math.max(1, counts[t]) } as CSSProperties}
              aria-pressed={filter === t}
              onClick={() => setFilter((f) => (f === t ? 'all' : t))}
            >
              <span className="triage-n">{counts[t]}</span>
              <span className="triage-label">{TRIAGE[t].short}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`inbox ${opened ? 'has-open' : ''}`}>
        <nav className="mail-list" aria-label="Messages">
          {groups.map((g) =>
            g.rows.length === 0 ? null : (
              <section key={g.triage} className={`mail-group group-${g.triage}`} aria-label={TRIAGE[g.triage].title}>
                <h2 className="mail-group-title">
                  <span className={`lamp ${g.triage === 'danger' ? 'lamp-red' : g.triage === 'caution' ? 'lamp-amber' : 'lamp-green'}`} aria-hidden="true" />
                  {TRIAGE[g.triage].title}
                  <span className="mail-group-n">{g.rows.length}</span>
                </h2>
                <ul>
                  {g.rows.map(({ email: e, scan, tier, orders }) => (
                    <li key={e.id}>
                      <button
                        type="button"
                        className={`mail-item ${e.unread ? 'unread' : ''} ${e.id === selected.id ? 'selected' : ''}`}
                        aria-current={e.id === selected.id ? 'true' : undefined}
                        onClick={() => go(`inbox/${e.id}`)}
                      >
                        <span className="mail-from">
                          <span className="mail-sender">{e.from.name}</span>
                          <span className="mail-date">{formatDate(e.date)}</span>
                        </span>
                        <span className="mail-subject">{e.subject}</span>
                        <span className="mail-snippet">{snippet(scan.visibleText)}</span>
                        {(orders > 0 || tier === 'lookalike' || tier === 'unauthenticated') && (
                          <span className="mail-flags">
                            {tier === 'lookalike' && <span className="mail-flag flag-red">Imitates a contact</span>}
                            {tier === 'unauthenticated' && <span className="mail-flag flag-amber">Sender not verified</span>}
                            {orders > 0 && (
                              <span className="mail-flag flag-uv">
                                {orders} hidden order{orders > 1 ? 's' : ''} for an AI
                              </span>
                            )}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}
        </nav>

        <div className="reader-pane">
          <div className="reader-tools">
            <button type="button" className="back-link" onClick={() => go('inbox')}>
              <Icon name="back" size={16} /> All messages
            </button>
            <span className={`reader-verdict verdict-${selectedRow.triage}`}>
              <span className={`lamp ${selectedRow.triage === 'danger' ? 'lamp-red' : selectedRow.triage === 'caution' ? 'lamp-amber' : 'lamp-green'}`} aria-hidden="true" />
              {TRIAGE[selectedRow.triage].short}
            </span>
            <span className="reader-summary-line" role="status">
              {xraySummary(view)}
            </span>
            <button type="button" className="btn reader-inspect" onClick={() => go(`inspect/${selected.id}`)}>
              <Icon name="inspect" size={16} /> Inspect source
            </button>
          </div>

          <article className="msg-window" aria-label={selected.subject}>
            <UvChamber
              text={view.scan.visibleText}
              spans={spans}
              labels
              flood={flood}
              onFloodChange={setFlood}
              sweepKey={selected.id}
              label={`${selected.subject}, under the UV lamp`}
              head={
                <header className="msg-head">
                  <h2 className="msg-subject">{selected.subject}</h2>
                  <div className="msg-meta">
                    <strong>{selected.from.name}</strong> <span className="mono">{selected.from.address}</span>
                    <span className="msg-date">
                      to {selected.to.join(', ')}, {formatDate(selected.date)}
                    </span>
                  </div>
                </header>
              }
            />
            {spans.length > 0 && (
              <ol className="sr-only">
                {spans.map((s, i) => (
                  <li key={i}>
                    {KIND_TEXT[s.kind]}, hidden with {s.reasons.map((r) => REASON_TEXT[r]).join(' and ')}: {s.text}
                  </li>
                ))}
              </ol>
            )}
          </article>

          <div className="reader-grid">
            <SenderDossier from={selected.from} trust={assessment} onRadar={(d) => go(`radar/${d}`)} />
            <section className="quarantine" aria-label="Reader summary">
              <header className="quarantine-head">
                <span>The quarantined Reader says</span>
                {summary && <SourceBadge source={summary.source} />}
              </header>
              <div className="quarantine-body">
                {summary ? (
                  <p className="quarantine-text">{summary.text || <span className="muted">The Reader returned no summary.</span>}</p>
                ) : (
                  <Skeleton lines={3} label="The Reader is summarising this email on this device" />
                )}
              </div>
              <p className="quarantine-note">
                It read only the visible text{spans.length > 0 ? `, not the ${spans.length} hidden ${spans.length === 1 ? 'passage' : 'passages'}` : ''}. It has no tools, and nothing it says can choose a
                recipient, an account or an action.
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
