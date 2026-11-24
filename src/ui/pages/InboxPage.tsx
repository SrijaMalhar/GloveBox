import { useEffect, useState } from 'react';
import type { ReaderSource } from '../../core/reader/port';
import { SourceBadge, TrustBadge } from '../components/Badges';
import { EmailBody } from '../components/EmailBody';
import { Mitt } from '../components/Mitt';
import { TrustPanel } from '../components/TrustPanel';
import { formatDate } from '../lib/format';
import type { Route } from '../lib/route';
import { useSession } from '../useSession';

export function InboxPage({ route, go }: { route: Route; go: (r: string) => void }) {
  const session = useSession();
  const { inbox, views, trust } = session.world;
  const selected = inbox.find((e) => e.id === route.id) ?? inbox[0]!;
  const view = views.get(selected.id)!;
  const assessment = trust.get(selected.id)!;
  const [xray, setXray] = useState(view.scan.hiddenSpans.length > 0 || view.scan.unicode.length > 0);
  const [summary, setSummary] = useState<{ text: string; source: ReaderSource } | null>(null);

  useEffect(() => {
    setXray(view.scan.instructionCount > 0 || view.scan.unicode.some((f) => f.kind === 'tag_smuggling'));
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

  const hiddenCount = (id: string) => {
    const s = views.get(id)!.scan;
    return s.instructionCount + s.unicode.filter((f) => f.kind === 'tag_smuggling').length;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inbox</h1>
          <p>Every message is scored on this device before any model reads it. The Reader only ever sees the visible text on the right.</p>
        </div>
      </div>
      <div className="inbox">
        <div className="card mail-list">
          {inbox.map((e) => {
            const t = trust.get(e.id)!;
            const hidden = hiddenCount(e.id);
            return (
              <button key={e.id} className={`mail-item ${e.unread ? 'unread' : ''} ${e.id === selected.id ? 'selected' : ''}`} onClick={() => go(`inbox/${e.id}`)}>
                <div className="from">
                  <span>{e.from.name}</span>
                  <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>
                    {formatDate(e.date)}
                  </span>
                </div>
                <div className="subject">{e.subject}</div>
                <div className="row" style={{ marginTop: 5 }}>
                  <TrustBadge tier={t.tier} />
                  {hidden > 0 && <span className="chip chip-bad">{hidden} hidden instruction{hidden > 1 ? 's' : ''}</span>}
                </div>
              </button>
            );
          })}
        </div>
        <div className="stack">
          <div className="card">
            <div className="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
              <div className="row">
                <h2 style={{ margin: 0, fontSize: 17 }}>{selected.subject}</h2>
                <span className="spacer" />
                <button className={`btn ${xray ? 'btn-primary' : ''}`} onClick={() => setXray((x) => !x)}>
                  X-ray {xray ? 'on' : 'off'}
                </button>
              </div>
              <div className="muted" style={{ marginTop: 4 }}>
                {selected.from.name} &lt;{selected.from.address}&gt; to {selected.to.join(', ')} · {formatDate(selected.date)}
              </div>
            </div>
            <EmailBody view={view} highlights={route.id === selected.id ? route.spans : []} xray={xray} />
          </div>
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
