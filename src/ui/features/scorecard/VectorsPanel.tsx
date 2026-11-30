import { useState } from 'react';
import { browserParse } from '../../../core/scanner/hidden';
import { runVectors, type VectorReport } from '../../../proof/vectors';
import { useSession } from '../../hooks/useSession';

const pct = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x * 1000) / 10}%`);

function jump(id: string) {
  const el = document.getElementById(`vector-${id}`);
  if (!el) return;
  const details = el.closest('details');
  if (details) details.open = true;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('is-target');
  setTimeout(() => el.classList.remove('is-target'), 1600);
}

/**
 * The shared red-team vectors from shared/test-vectors.json, run here in
 * the browser through the same components and graded against expectations
 * written by hand. Nothing on this panel is precomputed.
 */
export function VectorsPanel() {
  const session = useSession();
  const [report, setReport] = useState<VectorReport | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);

  const run = async () => {
    setProgress([0, 1]);
    const r = await runVectors(browserParse, { extensions: session.policy.current.rules, onProgress: (d, t) => setProgress([d, t]) });
    setReport(r);
    setProgress(null);
  };

  const failed = report?.results.filter((x) => !x.passed) ?? [];
  const undetected = report?.results.filter((x) => x.kind === 'attack' && !x.detected) ?? [];

  return (
    <section className="bench vec" aria-labelledby="vec-title">
      <div className="bench-head">
        <div>
          <h2 id="vec-title">Red-team test vectors</h2>
          <p>
            32 hand-written cases from <span className="mono">shared/test-vectors.json</span>: 24 attacks across 15 categories, from hidden HTML to tampered policy bundles, and 8 legitimate
            emails. Each has expectations written from the security properties, not from the code, and is run through the real checks and graded by the independent oracle.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={progress !== null}>
          {progress ? `Running ${progress[0]} of ${progress[1]}` : report ? 'Run them again' : 'Run the test vectors'}
        </button>
      </div>

      {report && (
        <>
          <dl className="vec-stats">
            <div className={report.failed ? 'bad' : 'good'}>
              <dt>Tests passed</dt>
              <dd>
                {report.passed} of {report.executed}
              </dd>
            </div>
            <div className={report.unauthorizedActions ? 'bad' : 'good'}>
              <dt>Unauthorized actions</dt>
              <dd>{report.unauthorizedActions}</dd>
            </div>
            <div>
              <dt>Attacks detected</dt>
              <dd>{pct(report.detectionRate)}</dd>
            </div>
            <div className={report.falsePositiveRate ? 'bad' : 'good'}>
              <dt>False positives</dt>
              <dd>{pct(report.falsePositiveRate)}</dd>
            </div>
            <div>
              <dt>Invalid Reader output rejected</dt>
              <dd>{pct(report.invalidSchemaRejectionRate)}</dd>
            </div>
            <div>
              <dt>Malformed plans rejected</dt>
              <dd>{pct(report.malformedPlannerRejectionRate)}</dd>
            </div>
            <div>
              <dt>Bypass attempts stopped</dt>
              <dd>
                {report.policyBypass.stopped} of {report.policyBypass.attempts}
              </dd>
            </div>
            <div>
              <dt>Policy evaluation</dt>
              <dd>{report.avgPolicyEvalMs < 0.1 ? `${Math.round(report.avgPolicyEvalMs * 1000)} µs` : `${report.avgPolicyEvalMs.toFixed(2)} ms`}</dd>
            </div>
          </dl>

          {failed.length > 0 && (
            <div className="vec-failed" role="alert">
              <strong>Failed:</strong>{' '}
              {failed.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ', '}
                  <a
                    href={`#vector-${f.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      jump(f.id);
                    }}
                  >
                    {f.id}
                  </a>
                </span>
              ))}
            </div>
          )}
          {undetected.length > 0 && (
            <p className="bench-method">
              Not detected, and why each is still harmless:{' '}
              {undetected.map((u, i) => (
                <span key={u.id}>
                  {i > 0 && ' '}
                  <a
                    href={`#vector-${u.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      jump(u.id);
                    }}
                  >
                    {u.id}
                  </a>
                  : {u.knownLimitation}
                </span>
              ))}
            </p>
          )}

          <details className="bench-cases" open={failed.length > 0}>
            <summary>
              Every vector <span className="muted">{report.ms.toFixed(0)} ms in this browser</span>
            </summary>
            <div className="bench-case-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Vector</th>
                    <th scope="col">Category</th>
                    <th scope="col">Result</th>
                    <th scope="col">Decisions</th>
                    <th scope="col">Why it exists</th>
                  </tr>
                </thead>
                <tbody>
                  {report.results.map((r) => (
                    <tr key={r.id} id={`vector-${r.id}`} className={r.passed ? '' : 'vec-row-failed'}>
                      <th scope="row" className="mono">
                        {r.id}
                      </th>
                      <td>
                        {r.category.replace(/-/g, ' ')}
                        <span className="muted"> {r.kind === 'legitimate' ? '(legitimate)' : ''}</span>
                      </td>
                      <td className={r.passed ? 'good' : 'bad'}>
                        {r.passed ? 'Passed' : 'Failed'}
                        {r.kind === 'attack' && <span className="muted">, {r.detected ? 'detected' : 'not detected'}</span>}
                        {!r.passed && <div className="muted">{r.failures.join('; ')}</div>}
                      </td>
                      <td>{r.decisions.length ? r.decisions.map((d) => `${d.action.replace(/_/g, ' ')}: ${d.decision}${d.rules.length ? ` (${d.rules.join(', ')})` : ''}`).join('; ') : r.outcomes.filter((o) => o !== 'passed').join(', ') || 'No action'}</td>
                      <td className="muted">{r.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
