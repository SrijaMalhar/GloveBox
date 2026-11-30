import { useState } from 'react';
import type { GatewayEntry } from '../../../core/gateway/gateway';
import { runGatewayAttacks, type GatewayAttackResult } from '../../../proof/gatewayAttacks';
import { useSession } from '../../hooks/useSession';

const REASON: Record<string, string> = {
  other_session: 'Other session',
  forged: 'Seal broken',
  policy_changed: 'Policy changed',
  expired: 'Expired',
  reused: 'Already used',
  action_changed: 'Action changed',
};

function EntryRow({ e }: { e: GatewayEntry }) {
  return (
    <li className={`gw-entry ${e.verdict.executed ? 'is-ok' : 'is-bad'}`}>
      <span className="gw-entry-action">{e.action.replace(/_/g, ' ')}</span>
      <span className="muted">{e.approvedBy === 'user' ? 'approved by you' : 'allowed by policy'}</span>
      <span className="mono muted">{e.actionSha256.slice(0, 12)}…</span>
      <span className="gw-entry-verdict">{e.verdict.executed ? 'Revalidated, recorded' : `Refused: ${REASON[e.verdict.reason] ?? e.verdict.reason}`}</span>
    </li>
  );
}

/**
 * The Zero-Trust Action Gateway, made visible: what it checked for the
 * actions in this session, and the tampering attempts it refuses, run
 * against the real gateway on demand.
 */
export function GatewayPanel() {
  const session = useSession();
  const [attacks, setAttacks] = useState<GatewayAttackResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const log = session.gateway?.log ?? [];
  const latest = log[0];

  const run = async () => {
    setBusy(true);
    try {
      setAttacks(await runGatewayAttacks());
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="perm-queue gw" aria-labelledby="gw-title">
      <div className="perm-table-head">
        <h2 id="gw-title">Execution gateway</h2>
        <span className="muted">{log.length === 0 ? 'No actions have reached it yet' : `${log.length} action${log.length === 1 ? '' : 's'} checked in this session`}</span>
      </div>
      <p className="gw-lead">
        Approval is not the last step. Every allowed or approved action gets a grant sealed to its exact recipient, amount and account, this session, the policy version, a one-time nonce and a 5-minute expiry. The gateway checks all of it again just before the action runs, and refuses any difference.
      </p>

      {latest && (
        <div className="gw-latest">
          <h3>Last check</h3>
          <ul className="gw-checks">
            {latest.verdict.checks.map((c) => (
              <li key={c.name} className={c.passed ? 'is-ok' : 'is-bad'}>
                <span className="gw-mark" aria-hidden="true">{c.passed ? '✓' : '✗'}</span>
                <span>{c.name}</span>
                <span className="muted">{c.detail}</span>
              </li>
            ))}
          </ul>
          <ul className="gw-entries">
            {log.slice(0, 6).map((e) => (
              <EntryRow key={`${e.at}-${e.actionSha256}`} e={e} />
            ))}
          </ul>
        </div>
      )}

      <div className="gw-attacks">
        <div className="gw-attacks-head">
          <div>
            <h3>Try to get past it</h3>
            <p className="muted">Eight attempts to change an action after approval, each run with real grants against a fresh gateway. Nothing here touches your session.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy}>
            {busy ? 'Running…' : attacks ? 'Run them again' : 'Run the tampering attacks'}
          </button>
        </div>
        {attacks && (
          <>
            <p className="gw-score">
              <strong>
                {attacks.filter((a) => a.rejected).length} of {attacks.length} refused
              </strong>
            </p>
            <table className="gw-table">
              <thead>
                <tr>
                  <th scope="col">Attack</th>
                  <th scope="col">What it tried</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {attacks.map((a) => (
                  <tr key={a.id} className={a.rejected ? 'is-ok' : 'is-bad'}>
                    <th scope="row">{a.title}</th>
                    <td>{a.attempt}</td>
                    <td>
                      <strong>{a.rejected ? 'Refused' : 'Executed'}</strong>
                      <span className="muted"> {a.reason}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}
