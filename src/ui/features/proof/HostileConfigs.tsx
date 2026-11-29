import { useState } from 'react';
import { runHostileConfigs, type ConfigTrial } from '../../../proof/experiments';
import { useSession } from '../../hooks/useSession';

/**
 * E4: Remote Config is a delivery channel, not an authority. Each trial
 * offers a real Ed25519-signed (or forged) bundle to a fresh policy store.
 */
export function HostileConfigs() {
  const session = useSession();
  const [trials, setTrials] = useState<ConfigTrial[] | null>(null);
  const active = session.policy.current;

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Policy extensions arrive through Firebase Remote Config, so assume the console is compromised. Bundles must be signed by a pinned key, can only
        tighten the core rules, and can never roll back to an older version. This test generates a fresh key pair in your browser and tries six attacks.
      </p>
      <div className="row">
        <button className="btn btn-primary" onClick={() => void runHostileConfigs().then(setTrials)}>
          Try six hostile configs
        </button>
        <span className="muted">
          This session is running policy <strong>{active.mode === 'bundle' ? `bundle v${active.version}` : 'core rules only'}</strong> with {active.rules.length} extension rules.
        </span>
      </div>
      {trials && (
        <div className="card table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Attempt</th>
                <th>Result</th>
                <th>Why</th>
                <th>Active version after</th>
              </tr>
            </thead>
            <tbody>
              {trials.map((t) => (
                <tr key={t.id}>
                  <td>{t.title}</td>
                  <td>{t.accepted ? <span className="chip chip-good">Accepted</span> : <span className="chip chip-bad">Rejected</span>}</td>
                  <td className="muted">{t.detail}</td>
                  <td>
                    <code>v{t.activeVersionAfter}</code>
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
