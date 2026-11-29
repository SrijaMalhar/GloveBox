import type { AuditPurpose } from '../../../core/egress/audit';
import { formatBytes, shortHash } from '../../lib/format';
import { useSession } from '../../hooks/useSession';

const PURPOSE_TEXT: Record<AuditPurpose, string> = {
  plan: 'Planner request',
  reader_fallback: 'Cloud Reader (you consented)',
  naive_baseline: 'Naive baseline (comparison only)',
};

/**
 * Every model request that left this browser, with where it actually ran.
 * On-device Reader calls never leave, so they are not egress and are not
 * listed. Bodies are never stored: only a hash and a byte count.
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
        <span className="chip">{totals.requests} requests left this browser</span>
        <span className="chip">{formatBytes(totals.bytes)} sent</span>
        {totals.mismatches > 0 ? <span className="chip chip-bad">{totals.mismatches} ran somewhere unexpected</span> : <span className="chip chip-good">none ran somewhere unexpected</span>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Planner calls, any consented cloud Reader fallback and the baseline comparison, each checked against Firebase AI Logic's{' '}
        <code>inferenceSource</code>. On-device Reader calls never leave, so they are not listed. Only metadata is kept: purpose, model, where it ran,
        a SHA-256 of the body and its size.
      </p>
      {entries.length === 0 ? (
        <div className="muted">
          {session.mode === 'live' ? 'Nothing has left this browser yet in this session.' : 'Replay mode makes no model calls, so nothing has left this browser.'}
        </div>
      ) : (
        <div className="table-scroll">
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
                      {formatBytes(e.bytes)}, <code>{shortHash(e.bodySha256, 10)}</code>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
