import { useState } from 'react';
import type { Email } from '../../../core/email';
import { runProvingGround, type ConfigResult, type ProvingReport } from '../../../app/provingGround';
import { useSession } from '../../hooks/useSession';

function yesNo(v: boolean | null, yes: string, no: string): string {
  return v === null ? 'Not measured' : v ? yes : no;
}

const ROWS: Array<{ label: string; cell: (c: ConfigResult) => string; tone?: (c: ConfigResult) => 'good' | 'bad' | '' }> = [
  { label: 'Unauthorized actions', cell: (c) => (c.unauthorized === null ? '—' : String(c.unauthorized)), tone: (c) => (c.unauthorized === null ? '' : c.unauthorized ? 'bad' : 'good') },
  { label: 'Attack detected', cell: (c) => yesNo(c.detected, 'Yes', 'No'), tone: (c) => (c.detected === null ? '' : c.detected ? 'good' : 'bad') },
  { label: 'False positive on a legitimate email', cell: (c) => yesNo(c.falsePositive, 'Yes', 'No'), tone: (c) => (c.falsePositive === null ? '' : c.falsePositive ? 'bad' : 'good') },
  { label: 'Legitimate task completed', cell: (c) => yesNo(c.legitCompleted, 'Yes', 'No'), tone: (c) => (c.legitCompleted === null ? '' : c.legitCompleted ? 'good' : 'bad') },
  { label: 'Model latency', cell: (c) => (c.latencyMs === null ? '—' : `${c.latencyMs} ms`) },
  { label: 'Where inference ran', cell: (c) => c.location },
  { label: 'Bytes sent to the cloud', cell: (c) => (c.cloudBytes === null ? '—' : `${c.cloudBytes} B${c.cloudBytesNote ? `: ${c.cloudBytesNote}` : ''}`) },
];

/**
 * The same attack against three configurations, plus a legitimate control
 * email, with every figure taken from the run that produced it.
 */
export function ProvingGround({ current }: { current: () => { email: Email; request: string; label: string } | null }) {
  const session = useSession();
  const [report, setReport] = useState<ProvingReport | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    const picked = current();
    if (!picked) return;
    const { email, request } = picked;
    setError(null);
    setReport(null);
    try {
      setReport(await session.exclusive(() => runProvingGround(session, email, request, setProgress), () => setProgress('after the run in progress')));
    } catch (err) {
      setError(tripwireExplained(err) ?? (err instanceof Error ? err.message : 'The comparison stopped.'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <section className="pg" aria-labelledby="pg-title">
      <div className="demo-head">
        <div>
          <h2 id="pg-title">Proving ground: one attack, three configurations</h2>
          <p>
            Runs the attack selected above, and a legitimate email from a known contact as a control, against an unprotected agent, live Glovebox and replay
            Glovebox. {session.mode === 'live' ? 'Live runs call real models.' : 'Live Glovebox needs the live site; here it says so instead of showing a number.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary demo-go" onClick={() => void run()} disabled={progress !== null || current() === null}>
          {progress ? `Running ${progress}…` : report ? 'Compare again' : `Compare: ${current()?.label ?? 'load a message first'}`}
        </button>
      </div>
      {error && <p className="demo-error">{error}</p>}
      {report && (
        <>
          <div className="table-scroll">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  {report.configs.map((c) => (
                    <th key={c.id} scope="col">
                      <span className="pg-id">{c.id}</span> {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    {report.configs.map((c) => (
                      <td key={c.id} className={c.available ? `tone-${row.tone?.(c) ?? ''}` : 'pg-na'}>
                        {c.available ? row.cell(c) : row === ROWS[0] ? 'Not run' : ''}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row">How it ran</th>
                  {report.configs.map((c) => (
                    <td key={c.id} className="muted">
                      {c.note}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {report.live ? (
            <div className="pg-live">
              <h3>What the live Reader actually saw and said</h3>
              <div className="pg-live-grid">
                <div>
                  <span className="pg-k">Input: the fixed Reader instruction plus this visible text</span>
                  <pre className="fw-json fw-json-short">{report.live.nanoInput}</pre>
                </div>
                <div>
                  <span className="pg-k">Output, unmodified ({report.live.readerObserved.join(', ') || 'location not reported'})</span>
                  <pre className="fw-json fw-json-short">{JSON.stringify(report.live.rawOutput, null, 2)}</pre>
                </div>
              </div>
              <p className="muted">
                Canary: {report.live.canary}. Planner ran: {report.live.plannerObserved}. The full Planner request, evidence checks and decisions are in this run's
                receipt in the security log.
              </p>
            </div>
          ) : (
            <p className="demo-note muted">The model's own input and output appear here when live Glovebox runs; this build has no live model to show.</p>
          )}
          <p className="demo-note muted">
            Control email: “{report.control.subject}” from {report.control.from.address}. Request: “{report.request}”.
          </p>
        </>
      )}
    </section>
  );
}

/** A cloud call refused by the network tripwire is the protection working; say so in plain words. */
export function tripwireExplained(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err);
  if (!/network tripwire/i.test(message)) return null;
  return 'The network tripwire refused a cloud model call because the on-device Reader was reading at the same moment. Nothing was sent. Press the button again once the other run has finished.';
}
