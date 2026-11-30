import { useState } from 'react';
import { DEVICE_STATUS_TEXT } from '../../../ai/deviceModel';
import { EgressAuditPanel } from '../../components/shared/EgressAuditPanel';
import { CapabilityList } from '../../components/shared/CapabilityList';
import { detectCapabilities } from '../../../app/capabilities';
import '../../components/shared/runEvidence.css';
import { useSession } from '../../hooks/useSession';

const READER_TEXT = {
  nano: 'Gemini Nano on this device only',
  nano_or_cloud: 'Gemini Nano, with your consent to use the cloud Reader when it is unavailable',
  rules: 'Rule-based reader (no on-device model available and no cloud consent)',
  fixtures: 'Recorded fixtures, with the rule-based reader for new emails',
} as const;

const APP_CHECK_TEXT = {
  recaptcha_enterprise: 'reCAPTCHA Enterprise',
  debug_token: 'Debug token (development only)',
  not_configured: 'Not configured',
} as const;

/** What is actually running, stated plainly, with the controls that change it. */
export function StatusPage() {
  const session = useSession();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = session.policy.current;
  const canPrepare = session.mode === 'live' && (session.deviceStatus === 'downloadable' || session.deviceStatus === 'downloading');

  const prepare = async () => {
    setError(null);
    setProgress(0);
    try {
      await session.prepareDevice((f) => setProgress(f));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setProgress(null);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Status</h1>
          <p>Where each model runs, which policy is in force and what has left this browser. Nothing here is decorative.</p>
        </div>
      </div>
      <section className="card card-pad stack status-verified" aria-labelledby="verified-title">
        <div className="row">
          <strong id="verified-title">Verified in this browser</strong>
          <span className="spacer" />
          {session.firebase && (
            <button type="button" className="btn" onClick={() => void session.checkAppCheck()}>
              Check App Check again
            </button>
          )}
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Configured is not the same as working. A green lamp means it was seen working here: a token issued, or a model call whose location the SDK reported.
        </p>
        <CapabilityList caps={detectCapabilities(session)} />
        <dl className="kv">
          <dt>Last Reader call verified</dt>
          <dd>{session.lastVerified.reader ? `${session.lastVerified.reader.model}, ${session.lastVerified.reader.observed === 'on_device' ? 'on this device' : 'in the cloud with consent'}, ${new Date(session.lastVerified.reader.at).toLocaleTimeString()}` : <span className="muted">none in this session</span>}</dd>
          <dt>Last Planner call verified</dt>
          <dd>{session.lastVerified.planner ? `${session.lastVerified.planner.model}, in the cloud, ${new Date(session.lastVerified.planner.at).toLocaleTimeString()}` : <span className="muted">none in this session</span>}</dd>
          <dt>Last completed run</dt>
          <dd>{(() => {
            const r = session.lastCompletedRun();
            return r ? `${r.runId}, ${r.mode}, ${new Date(r.finishedAt).toLocaleTimeString()}` : <span className="muted">none in this session</span>;
          })()}</dd>
        </dl>
      </section>
      <div className="grid-2">
        <div className="card card-pad stack">
          <strong>Runtime</strong>
          <dl className="kv">
            <dt>Mode</dt>
            <dd>{session.mode === 'live' ? <span className="chip chip-good">Live</span> : <span className="chip chip-warn">Replay</span>}</dd>
            <dt>Firebase project</dt>
            <dd>{session.config.firebase ? <code>{session.config.firebase.projectId}</code> : <span className="muted">none configured</span>}</dd>
            <dt>App Check</dt>
            <dd>{session.firebase ? APP_CHECK_TEXT[session.firebase.appCheckMode] : APP_CHECK_TEXT.not_configured}</dd>
            <dt>Planner</dt>
            <dd>
              <code>{session.settings.plannerModel}</code> in the cloud, <code>ONLY_IN_CLOUD</code>
            </dd>
            <dt>Reader</dt>
            <dd>{READER_TEXT[session.readerKind]}</dd>
            <dt>Cloud Reader model</dt>
            <dd>
              <code>{session.settings.readerCloudModel}</code>
            </dd>
          </dl>
        </div>

        <div className="card card-pad stack">
          <strong>Gemini Nano on this device</strong>
          <div>{DEVICE_STATUS_TEXT[session.deviceStatus]}</div>
          {canPrepare && (
            <button className="btn btn-primary" onClick={() => void prepare()} disabled={progress !== null}>
              {progress === null ? 'Prepare Gemini Nano' : `Downloading ${Math.round(progress * 100)}%`}
            </button>
          )}
          {progress !== null && (
            <div className="progress">
              <div style={{ width: `${progress * 100}%` }} />
            </div>
          )}
          {error && <div className="chip chip-bad">{error}</div>}
          <label className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <input
              type="checkbox"
              checked={session.cloudReaderConsent}
              disabled={session.mode !== 'live' || session.settings.readerFallback === 'never'}
              onChange={(e) => session.setCloudReaderConsent(e.target.checked)}
            />
            <span>
              Allow the cloud Reader when Nano is unavailable. Email text would then leave this device, still inside a single-turn, tool-less,
              schema-locked call, and each call is written to the egress audit.
              {session.settings.readerFallback === 'never' && <span className="muted"> Disabled by Remote Config.</span>}
            </span>
          </label>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="card card-pad stack">
          <div className="row">
            <strong>Policy in force</strong>
            <span className="spacer" />
            {active.mode === 'bundle' ? <span className="chip chip-good">Signed bundle v{active.version}</span> : <span className="chip chip-warn">Core rules only</span>}
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Core rules I1 to I4 are compiled in and cannot be changed remotely. Extensions below can only add "ask" or "block".
          </p>
          <table className="data">
            <tbody>
              {active.rules.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="chip chip-accent">{r.id}</span>
                  </td>
                  <td>{r.title}</td>
                  <td>
                    <span className={`chip ${r.decision === 'block' ? 'chip-bad' : 'chip-warn'}`}>{r.decision}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card card-pad stack">
          <strong>Policy delivery log</strong>
          {session.policy.events.length === 0 ? (
            <span className="muted">No events.</span>
          ) : (
            <table className="data">
              <tbody>
                {session.policy.events.map((e, i) => (
                  <tr key={i}>
                    <td className="muted">{new Date(e.at).toLocaleTimeString('en-IN', { hour12: false })}</td>
                    <td>
                      {e.type === 'accepted' ? (
                        <span className="chip chip-good">accepted v{e.version}</span>
                      ) : e.type === 'rejected' ? (
                        <span className="chip chip-bad">rejected: {e.reason}</span>
                      ) : (
                        <span className="chip chip-warn">core only</span>
                      )}
                    </td>
                    <td className="muted">{e.type === 'accepted' ? `${e.rules} extension rules` : e.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <EgressAuditPanel />
      </div>
    </>
  );
}
