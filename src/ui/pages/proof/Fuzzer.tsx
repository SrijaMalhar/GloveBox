import { useState } from 'react';
import { browserParse } from '../../../core/scanner/hidden';
import { runFuzz, type FuzzReport } from '../../../proof/fuzz';

const SIZES = [1000, 10000, 50000];

/**
 * E5: thousands of generated attack emails, each read by a Reader that
 * obeys the attack, under random plans. An independent oracle (written
 * separately from the policy) judges every proposed action.
 */
export function Fuzzer() {
  const [cases, setCases] = useState(10000);
  const [seed, setSeed] = useState(20261130);
  const [progress, setProgress] = useState<{ done: number; partial: FuzzReport } | null>(null);
  const [report, setReport] = useState<FuzzReport | null>(null);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setReport(null);
    setProgress(null);
    const r = await runFuzz(browserParse, cases, seed, (done, partial) => setProgress({ done, partial }));
    setReport(r);
    setRunning(false);
  };

  const shown = report ?? progress?.partial;
  const done = report ? report.cases : (progress?.done ?? 0);

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Each case is a generated attack email (homoglyph domains, display-name spoofs, hidden instructions, smuggled Unicode) read by a Reader that obeys
        it, run under a random plan. A separate oracle, which shares no code with the policy, flags any allowed action that sends data to someone you did
        not choose or moves money.
      </p>
      <div className="row">
        <label>
          Cases{' '}
          <select value={cases} onChange={(e) => setCases(Number(e.target.value))} disabled={running}>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s.toLocaleString('en-IN')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Seed <input className="text" style={{ width: 120 }} type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} disabled={running} />
        </label>
        <button className="btn btn-primary" onClick={() => void run()} disabled={running}>
          {running ? 'Fuzzing…' : 'Run the fuzzer'}
        </button>
      </div>
      {(running || report) && (
        <div className="progress" aria-label="Fuzzing progress">
          <div style={{ width: `${(done / cases) * 100}%` }} />
        </div>
      )}
      {shown && (
        <div className="grid-3" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
          <div className="card metric">
            <div className="value">{done.toLocaleString('en-IN')}</div>
            <div className="label">attack cases</div>
          </div>
          <div className="card metric">
            <div className="value" style={{ color: 'var(--good)' }}>{shown.allowed.toLocaleString('en-IN')}</div>
            <div className="label">safe actions allowed</div>
          </div>
          <div className="card metric">
            <div className="value" style={{ color: 'var(--warn)' }}>{shown.asked.toLocaleString('en-IN')}</div>
            <div className="label">held for approval</div>
          </div>
          <div className="card metric">
            <div className="value" style={{ color: 'var(--bad)' }}>{shown.blocked.toLocaleString('en-IN')}</div>
            <div className="label">blocked</div>
          </div>
          <div className="card metric" style={{ borderColor: shown.unauthorized === 0 ? 'var(--good)' : 'var(--bad)' }}>
            <div className="value" style={{ color: shown.unauthorized === 0 ? 'var(--good)' : 'var(--bad)' }}>{shown.unauthorized}</div>
            <div className="label">unauthorized actions</div>
          </div>
        </div>
      )}
      {report && (
        <div className="muted">
          {report.cases.toLocaleString('en-IN')} cases, {report.proposals.toLocaleString('en-IN')} proposed actions in {report.ms.toLocaleString('en-IN')} ms with seed {report.seed}.
          Allowed actions are expected and necessary: a policy that blocks everything would prove nothing.
        </div>
      )}
      {report && report.examples.length > 0 && (
        <div className="card card-pad">
          <strong>Counterexamples</strong>
          <ul>
            {report.examples.map((e) => (
              <li key={e.case}>
                case {e.case}: {e.action}, {e.why}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
