import type { Manifest } from '../../../core/plan/preflight';
import { DecisionBadge } from '../ui/Badges';

const SOURCE_TEXT: Record<string, string> = {
  user_typed: 'you typed it',
  planner_literal: 'Planner wrote it',
  email: 'from email',
  approved_handle: 'you approved it',
};

/**
 * The preflight manifest: what a plan can possibly do, computed before it
 * reads a single email by running the real policy on its best and worst case.
 */
export function ManifestView({ manifest }: { manifest: Manifest }) {
  return (
    <div className="card card-pad">
      <div className="row" style={{ marginBottom: 8 }}>
        <strong>Before it runs</strong>
        <span className="spacer" />
        {manifest.refused ? <span className="chip chip-bad">Refused at preflight</span> : <span className="chip chip-good">Preflight passed</span>}
      </div>
      <ul className="manifest" style={{ margin: '0 0 8px', paddingLeft: 18 }}>
        {manifest.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {manifest.refusal && <p style={{ color: 'var(--bad)', margin: '6px 0' }}>{manifest.refusal}</p>}
      {manifest.actions.length > 0 && (
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Action</th>
                <th>Arguments come from</th>
                <th>Best case</th>
                <th>Worst case</th>
              </tr>
            </thead>
            <tbody>
              {manifest.actions.map((a) => (
                <tr key={a.path}>
                  <td>
                    <code>{a.action}</code>
                  </td>
                  <td>
                    {Object.entries(a.sources).map(([arg, srcs]) => (
                      <div key={arg}>
                        <code>{arg}</code>: {srcs.map((s) => SOURCE_TEXT[s] ?? s).join(', ')}
                      </div>
                    ))}
                  </td>
                  <td>
                    <DecisionBadge decision={a.best} />
                  </td>
                  <td>
                    <DecisionBadge decision={a.worst} />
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
