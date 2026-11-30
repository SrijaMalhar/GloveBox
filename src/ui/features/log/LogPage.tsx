import { TripwirePanel } from '../../components/shared/ProtectionOverview';
import { useEffect, useState } from 'react';
import type { EventResult } from '../../../app/securityEvents';
import { EventTimeline } from '../../components/shared/EventTimeline';
import { RunEvidence } from '../../components/shared/RunEvidence';
import { useSession } from '../../hooks/useSession';
import './log.css';

type Filter = 'all' | 'blocked' | 'flagged' | 'held';

const ORIGIN: Record<string, string> = { ask: 'Ask', lab: 'Attack Lab', benchmark: 'Benchmark', arena: 'Arena', judge: 'Judge Mode' };

const MATCH: Record<Exclude<Filter, 'all'>, EventResult[]> = {
  blocked: ['blocked', 'breached'],
  flagged: ['flagged', 'quarantined'],
  held: ['held'],
};

/**
 * Every security timeline produced in this session, newest first. Kept in
 * memory on this device; export it as JSON to attach to a report.
 */
export function LogPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [filter, setFilter] = useState<Filter>('all');
  const episodes = [...session.events.all()].reverse();
  const events = episodes.flatMap((e) => e.events);
  const count = (rs: EventResult[]) => events.filter((e) => rs.includes(e.result)).length;
  // Only the boundary row says whether Glovebox held; a benchmark's baseline row can be 'breached' by design.
  const breaches = events.filter((e) => e.stage === 'boundary' && e.result === 'breached').length;

  useEffect(() => {
    document.title = 'Security log | Glovebox';
  }, []);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(session.events.all(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `glovebox-security-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const shown = episodes
    .map((e) => ({ ...e, events: filter === 'all' ? e.events : e.events.filter((x) => MATCH[filter].includes(x.result)) }))
    .filter((e) => e.events.length > 0);

  return (
    <div className="log-page">
      <header className="page-head">
        <div>
          <h1>Security log</h1>
          <p>Every run leaves a trace: what arrived, what was flagged, what the policy decided and whether the boundary held. Kept on this device.</p>
        </div>
      </header>

      <TripwirePanel go={go} />

      <dl className="log-tally">
        <div>
          <dt>Runs</dt>
          <dd>{episodes.length}</dd>
        </div>
        <div>
          <dt>Events</dt>
          <dd>{events.length}</dd>
        </div>
        <div>
          <dt>Flagged</dt>
          <dd className="t-amber">{count(['flagged', 'quarantined'])}</dd>
        </div>
        <div>
          <dt>Blocked</dt>
          <dd className="t-red">{count(['blocked'])}</dd>
        </div>
        <div>
          <dt>Boundary</dt>
          <dd className={breaches ? 't-red' : 't-green'}>{breaches ? `${breaches} breached` : episodes.length ? 'Held every time' : 'No runs yet'}</dd>
        </div>
      </dl>

      {episodes.length === 0 ? (
        <div className="log-empty">
          <strong>Nothing logged yet.</strong>
          <span>Run a request in Ask or an attack in the Lab, and its timeline appears here.</span>
          <div className="log-empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => go('lab')}>
              Open the Attack Lab
            </button>
            <button type="button" className="btn" onClick={() => go('ask')}>
              Ask Glovebox something
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="log-tools">
            <div className="seg" role="group" aria-label="Show">
              {(['all', 'blocked', 'flagged', 'held'] as Filter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === 'all' ? 'Everything' : f === 'held' ? 'Held for approval' : f[0]!.toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <button type="button" className="btn" onClick={exportJson}>
              Export as JSON
            </button>
          </div>
          <div className="log-episodes">
            {shown.length === 0 && <p className="muted">No events of that kind yet.</p>}
            {shown.map((e) => (
              <article key={e.id} className="log-episode">
                <header>
                  <span className="log-origin">{ORIGIN[e.origin] ?? e.origin}</span>
                  <strong>{e.title}</strong>
                  <time className="muted" dateTime={e.at}>
                    {new Date(e.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </time>
                </header>
                <EventTimeline events={e.events} title={`Run ${e.id}`} compact={filter !== 'all'} />
                {e.record && (
                  <details className="log-evidence">
                    <summary>
                      How it ran, and its security receipt <span className="muted mono">{e.record.runId}</span>
                    </summary>
                    <RunEvidence record={e.record} />
                  </details>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
