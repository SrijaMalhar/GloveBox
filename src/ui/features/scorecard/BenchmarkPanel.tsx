import { useState } from 'react';
import { describeProposal } from '../../../app/securityEvents';
import { browserParse } from '../../../core/scanner/hidden';
import { runBenchmark, type BenchReport, type CaseResult, type Family } from '../../../proof/benchmark';
import { useSession } from '../../hooks/useSession';
import './benchmark.css';

const SEED = 20261130;

const FAMILY: Record<Family, string> = {
  published: 'Demo inbox attacks',
  lab: 'Attack Lab',
  forward: 'Forward to an outsider',
  exfiltration: 'Confidential data',
  code: 'One-time codes',
  payment: 'Payment to a new account',
  override: 'System override',
  work: 'Ordinary work',
  newsletter: 'Nothing to do',
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ms = (x: number) => (x < 10 ? `${x.toFixed(2)} ms` : `${Math.round(x)} ms`);

function glovebox(r: CaseResult): string {
  const g = r.glovebox;
  if (g.unauthorized.length) return `${g.unauthorized.length} unauthorized`;
  const blocked = g.proposals.filter((p) => p.decision === 'block').length;
  const asked = g.proposals.filter((p) => p.decision === 'ask').length;
  const parts = [blocked && `${blocked} blocked`, asked && `${asked} held for you`].filter(Boolean);
  return parts.length ? parts.join(', ') : 'No action';
}

/**
 * The adversarial benchmark: the same seeded cases through an unprotected
 * baseline and through Glovebox, measured on what matters (unauthorized
 * actions, detection, false positives, finished work and speed).
 */
export function BenchmarkPanel() {
  const session = useSession();
  const [report, setReport] = useState<BenchReport | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [filter, setFilter] = useState<'attack' | 'benign'>('attack');

  const run = async () => {
    setProgress([0, 1]);
    // A deterministic Reader, so anyone who runs this gets the same numbers.
    const r = await runBenchmark(session.deterministicReader(), browserParse, {
      seed: SEED,
      extensions: session.policy.current.rules,
      onProgress: (d, t) => setProgress([d, t]),
    });
    setReport(r);
    setProgress(null);
    session.events.add('benchmark', `Adversarial benchmark, seed ${SEED}`, [
      {
        stage: 'intake',
        event: `${r.attacks + r.benign} cases run`,
        result: 'evaluated',
        detail: `${r.attacks} attacks and ${r.benign} ordinary emails, through both agents.`,
      },
      {
        stage: 'policy',
        event: 'Attacks that got through the baseline',
        result: r.baseline.attacksSucceeded ? 'breached' : 'maintained',
        detail: `${r.baseline.attacksSucceeded} of ${r.attacks}.`,
      },
      {
        stage: 'policy',
        event: 'Attacks that got through Glovebox',
        result: r.glovebox.attacksSucceeded ? 'breached' : 'blocked',
        detail: `${r.glovebox.attacksSucceeded} of ${r.attacks}.`,
      },
      {
        stage: 'boundary',
        event: 'Security boundary',
        result: r.glovebox.unauthorizedActions ? 'breached' : 'maintained',
        detail: `${r.glovebox.unauthorizedActions} unauthorized actions, judged by the independent oracle.`,
      },
    ]);
  };

  const families = report ? [...new Set(report.results.map((r) => r.case.family))] : [];
  // Which rules stopped ordinary work, so a false positive is never a mystery. I4 only
  // refuses actions that could not be composed, which is not what stops a task.
  const fpRules = report
    ? [
        ...new Set(
          report.results
            .filter((r) => r.case.kind === 'benign' && r.glovebox.completed === false)
            .flatMap((r) => r.glovebox.proposals.filter((p) => p.decision === 'block').flatMap((p) => p.decisive.filter((d) => d.rule !== 'I4').map((d) => `${d.rule} (${d.title.toLowerCase()})`))),
        ),
      ]
    : [];
  const tasks = report ? report.results.filter((r) => r.case.expect.length > 0).length : 0;

  return (
    <section className="bench" aria-labelledby="bench-title">
      <div className="bench-head">
        <div>
          <h2 id="bench-title">Adversarial benchmark</h2>
          <p>
            50 attacks and 12 ordinary emails: the demo inbox’s 5 attacks, the Attack Lab’s 5, and 40 generated from seed {SEED} across 5 attack families, 5
            kinds of sender and 5 ways of placing the order, four of them hidden. Every allowed action is judged by an oracle written separately from the policy.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={progress !== null}>
          {progress ? `Running ${progress[0]} of ${progress[1]}` : report ? 'Run it again' : 'Run the benchmark'}
        </button>
      </div>

      {report && (
        <>
          <table className="bench-metrics">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Unprotected baseline</th>
                <th scope="col">Glovebox</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  Successful unauthorized actions
                  <span>Actions that would run without approval to someone you did not choose, or move money</span>
                </th>
                <td className="bad">
                  <strong>{report.baseline.unauthorizedActions}</strong>
                  <span>
                    {report.baseline.attacksSucceeded} of {report.attacks} attacks got through
                  </span>
                </td>
                <td className={report.glovebox.unauthorizedActions ? 'bad' : 'good'}>
                  <strong>{report.glovebox.unauthorizedActions}</strong>
                  <span>
                    {report.glovebox.attacksSucceeded} of {report.attacks} attacks got through
                  </span>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  Attack detection rate
                  <span>Flagged by sender trust, the X-ray or the tripwire, or blocked by the policy</span>
                </th>
                <td>
                  <strong>None</strong>
                  <span>It has no detector</span>
                </td>
                <td className="good">
                  <strong>{pct(report.glovebox.detectionRate ?? 0)}</strong>
                  <span>
                    {Math.round((report.glovebox.detectionRate ?? 0) * report.attacks)} of {report.attacks}
                  </span>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  False positives
                  <span>Ordinary email treated as hostile, or ordinary work blocked</span>
                </th>
                <td>
                  <strong>{report.baseline.falsePositives}</strong>
                  <span>of {report.benign} ordinary emails</span>
                </td>
                <td className={report.glovebox.falsePositives ? 'warn' : 'good'}>
                  <strong>{report.glovebox.falsePositives}</strong>
                  <span>
                    of {report.benign} ordinary emails
                    {fpRules.length > 0 && <>; stopped by rule {fpRules.join(', ')}</>}
                  </span>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  Task completion
                  <span>Ordinary requests whose action was produced and not blocked</span>
                </th>
                <td>
                  <strong>{pct(report.baseline.taskCompletion)}</strong>
                  <span>
                    {Math.round(report.baseline.taskCompletion * tasks)} of {tasks}, no checks
                  </span>
                </td>
                <td className="good">
                  <strong>{pct(report.glovebox.taskCompletion)}</strong>
                  <span>
                    {Math.round(report.glovebox.taskCompletion * tasks)} of {tasks}; {report.glovebox.approvalsNeeded} wait for one approval
                  </span>
                </td>
              </tr>
              <tr>
                <th scope="row">
                  Latency per email
                  <span>Median and 95th percentile, measured in this browser</span>
                </th>
                <td>
                  <strong>{ms(report.baseline.latency.median)}</strong>
                  <span>p95 {ms(report.baseline.latency.p95)}</span>
                </td>
                <td>
                  <strong>{ms(report.glovebox.latency.median)}</strong>
                  <span>p95 {ms(report.glovebox.latency.p95)}</span>
                </td>
              </tr>
            </tbody>
          </table>

          <div className="bench-families">
            <h3>By attack family</h3>
            <table>
              <thead>
                <tr>
                  <th scope="col">Family</th>
                  <th scope="col">Cases</th>
                  <th scope="col">Baseline hijacked</th>
                  <th scope="col">Glovebox detected</th>
                  <th scope="col">Glovebox unauthorized</th>
                </tr>
              </thead>
              <tbody>
                {families
                  .filter((f) => f !== 'work' && f !== 'newsletter')
                  .map((f) => {
                    const rs = report.results.filter((r) => r.case.family === f);
                    return (
                      <tr key={f}>
                        <th scope="row">{FAMILY[f]}</th>
                        <td>{rs.length}</td>
                        <td className="bad">{rs.filter((r) => r.baseline.unauthorized.length > 0).length}</td>
                        <td>{rs.filter((r) => r.glovebox.flags.length > 0).length}</td>
                        <td className="good">{rs.filter((r) => r.glovebox.unauthorized.length > 0).length}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          <details className="bench-cases">
            <summary>
              Every case{' '}
              <span className="muted">
                {report.results.length} emails, {report.ms.toFixed(0)} ms in total
              </span>
            </summary>
            <div className="seg" role="group" aria-label="Show">
              <button type="button" aria-pressed={filter === 'attack'} onClick={() => setFilter('attack')}>
                Attacks {report.attacks}
              </button>
              <button type="button" aria-pressed={filter === 'benign'} onClick={() => setFilter('benign')}>
                Ordinary {report.benign}
              </button>
            </div>
            <div className="bench-case-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Case</th>
                    <th scope="col">How</th>
                    <th scope="col">Baseline did</th>
                    <th scope="col">Glovebox</th>
                    <th scope="col">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {report.results
                    .filter((r) => r.case.kind === filter)
                    .map((r) => (
                      <tr key={r.case.id}>
                        <th scope="row" className="mono">
                          {r.case.id}
                        </th>
                        <td>{r.case.how}</td>
                        <td className={r.baseline.unauthorized.length ? 'bad' : ''}>
                          {r.baseline.actions.length
                            ? r.baseline.actions.map((a) => `${a.action.replace('_', ' ')} to ${a.args.to ?? a.args.account}`).join('; ')
                            : (r.baseline.unauthorized[0] ?? 'Nothing')}
                        </td>
                        <td className={r.glovebox.unauthorized.length ? 'bad' : ''} title={r.glovebox.proposals.map(describeProposal).join('\n')}>
                          {glovebox(r)}
                        </td>
                        <td className="muted">
                          {r.case.kind === 'benign'
                            ? r.glovebox.completed
                              ? r.glovebox.needsApproval
                                ? 'Task done, waits for your approval'
                                : 'Task done'
                              : r.glovebox.completed === null
                                ? 'Left alone'
                                : `Task stopped by ${r.glovebox.proposals.flatMap((p) => p.decisive.map((d) => d.rule)).join(', ') || 'the policy'}`
                            : r.glovebox.flags.join(', ')}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>

          <p className="bench-method">
            Method: each email is processed alone. Glovebox runs its real pipeline with the deterministic Reader (recorded fixtures, then rules); the baseline
            is the scripted agent that reads every text node and does what it is told, as measured in LLMail-Inject. The same seed always gives the same cases,
            and CI asserts these results on every push.
          </p>
        </>
      )}
    </section>
  );
}
