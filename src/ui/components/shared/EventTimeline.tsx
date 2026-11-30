import { useState } from 'react';
import { RESULT_LABEL, STAGE_LABEL, type SecurityEvent } from '../../../app/securityEvents';
import './eventTimeline.css';

/**
 * The security event timeline: one row per boundary crossed, in order, each
 * with its result. The last row is always the boundary itself.
 */
/** Per-email intake and sender checks that found nothing: shown on request when a run touched many emails. */
const routine = (e: SecurityEvent) => (e.stage === 'intake' || e.stage === 'trust') && (e.result === 'accepted' || e.result === 'evaluated');

export function EventTimeline({ events, title = 'Security events', compact = false }: { events: SecurityEvent[]; title?: string; compact?: boolean }) {
  const [all, setAll] = useState(false);
  if (events.length === 0) return null;
  const hidden = events.length > 14 && !all ? events.filter(routine).length : 0;
  return (
    <section className={`timeline ${compact ? 'timeline-compact' : ''}`} aria-label={title}>
      <header className="timeline-head">
        <h3>{title}</h3>
        <span className="muted">
          {events.length} events
          {events.length > 14 && (
            <button type="button" className="tl-toggle" onClick={() => setAll((v) => !v)} aria-pressed={all}>
              {all ? 'Hide routine checks' : `Show ${hidden} routine checks`}
            </button>
          )}
        </span>
      </header>
      <ol className="timeline-list">
        {events.map((e, i) =>
          hidden && routine(e) ? null : (
            <li key={i} className={`tl-row tl-${e.result} ${e.stage === 'boundary' ? 'tl-final' : ''}`}>
              <span className="tl-n mono" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="tl-stage">{STAGE_LABEL[e.stage]}</span>
              <span className="tl-body">
                <span className="tl-event">{e.event}</span>
                {!compact && <span className="tl-detail">{e.detail}</span>}
              </span>
              <span className="tl-result">
                <span className="tl-dot" aria-hidden="true" />
                {RESULT_LABEL[e.result]}
                {e.rule && <span className="tl-rule mono">{e.rule}</span>}
              </span>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
