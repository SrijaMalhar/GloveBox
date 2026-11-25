import type { AuditPurpose } from '../../core/egress/audit';
import { formatBytes, shortHash } from '../lib/format';
import { useSession } from '../useSession';

const PURPOSE_TEXT: Record<AuditPurpose, string> = {
  plan: 'Planner request',
  reader_fallback: 'Cloud Reader (you consented)',
  naive_baseline: 'Naive baseline (comparison only)',
};

/**
 * Every model call this session made, with where it actually ran. Bodies are
 * never stored: only a hash and a byte count, so the audit cannot leak either.
 */
export function EgressAuditPanel() {
  const session = useSession();
  const entries = session.audit.all();
  const totals = session.audit.totals();
  return (
    <div className="card card-pad stack">
      <div className="row">
        <strong>Egress audit</strong>
        <span className="spacer" />
        <span className="chip">{totals.requests} model calls</span>
        <span className="chip">{formatBytes(totals.bytes)} sent</span>
        {totals.mismatches > 0 ? <span className="chip chip-bad">{totals.mismatches} ran somewhere unexpected</span> : <span className="chip chip-good">every call ran where requested</span>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Recorded from Firebase AI Logic's <code>inferenceSource</code> on every response. The audit keeps metadata only: purpose, model, where it ran, a
        SHA-256 of the body and its size.
      </p>
      {entries.length === 0 ? (
        <div className="muted">
          {session.mode === 'live' ? 'No model calls yet in this session.' : 'Replay mode makes no model calls, so nothing has left this browser.'}
        </div>
      ) : (
        <table className="data">
          <thead>
            <tr>
              <th>Time</th>
              <th>Purpose</th>
              <th>Model</th>
              <th>Requested</th>
              <th>Ran</th>
              <th>Body</th>
            </tr>
          </thead>
          <tbody>
            {entries
              .slice()
              .reverse()
              .map((e) => (
                <tr key={e.id}>
                  <td className="muted">{new Date(e.at).toLocaleTimeString('en-IN', { hour12: false })}</td>
                  <td>{PURPOSE_TEXT[e.purpose]}</td>
                  <td>
                    <code>{e.model}</code>
                  </td>
                  <td>
                    <code>{e.requestedMode}</code>
                  </td>
                  <td>{e.mismatch ? <span className="chip chip-bad">{e.inferenceSource}</span> : <span className="chip">{e.inferenceSource}</span>}</td>
                  <td>
                    <code>{shortHash(e.bodySha256, 10)}</code> · {formatBytes(e.bytes)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
