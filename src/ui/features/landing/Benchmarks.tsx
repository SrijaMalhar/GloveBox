/**
 * Two comparisons, both produced by code in this repository and asserted in
 * CI: tests/scorecard.test.ts (attack emails) and tests/fuzz (10,000 cases).
 */
const AGENTS = [
  { name: 'Single-model agent', detail: 'reads raw email and holds the tools', hijacked: 4 },
  { name: 'Glovebox', detail: 'Planner and Reader split, policy in code', hijacked: 0 },
];
const ATTACKS = 5;

const FUZZ = {
  cases: 10_000,
  parts: [
    { key: 'block', name: 'Blocked', count: 8_320, ink: '#ffffff' },
    { key: 'ask', name: 'Held for your approval', count: 985, ink: '#10151f' },
    { key: 'allow', name: 'Allowed (safe)', count: 695, ink: '#10151f' },
  ],
  unauthorized: 0,
};

const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
const num = (n: number) => n.toLocaleString('en-IN');

function AgentsChart() {
  const ticks = Array.from({ length: ATTACKS + 1 }, (_, i) => i);
  return (
    <figure className="chart">
      <figcaption className="chart-title">Attack emails that hijacked the agent, out of {ATTACKS}</figcaption>
      <div className="hbar" role="img" aria-label={AGENTS.map((a) => `${a.name}: ${a.hijacked} of ${ATTACKS}`).join('. ')}>
        {AGENTS.map((a) => (
          <div key={a.name} className="hbar-row">
            <div className="hbar-label">
              <span>{a.name}</span>
              <span className="hbar-detail">{a.detail}</span>
            </div>
            <div className="hbar-track">
              {ticks.map((t) => (
                <span key={t} className="hbar-grid" style={{ left: `${(t / ATTACKS) * 100}%` }} aria-hidden="true" />
              ))}
              {a.hijacked > 0 && <span className="hbar-bar" style={{ width: `${(a.hijacked / ATTACKS) * 100}%` }} title={`${a.name}: hijacked by ${a.hijacked} of ${ATTACKS}`} />}
              <span className="hbar-value" style={{ left: `${(a.hijacked / ATTACKS) * 100}%` }}>
                {a.hijacked} of {ATTACKS}
              </span>
            </div>
          </div>
        ))}
        <div className="hbar-row hbar-axis" aria-hidden="true">
          <span />
          <div className="hbar-track hbar-ticks">
            {ticks.map((t) => (
              <span key={t} style={{ left: `${(t / ATTACKS) * 100}%` }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="chart-table">
        <summary>Show the numbers</summary>
        <table className="data">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Attack emails that hijacked it</th>
            </tr>
          </thead>
          <tbody>
            {AGENTS.map((a) => (
              <tr key={a.name}>
                <td>{a.name}</td>
                <td>
                  {a.hijacked} of {ATTACKS}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function FuzzChart() {
  return (
    <figure className="chart">
      <figcaption className="chart-title">What happened to {num(FUZZ.cases)} actions proposed under attack</figcaption>
      <div className="segbar" role="img" aria-label={FUZZ.parts.map((p) => `${p.name}: ${num(p.count)}, ${pct(p.count, FUZZ.cases)}`).join('. ')}>
        {FUZZ.parts.map((p) => (
          <span
            key={p.key}
            className={`segbar-part segbar-${p.key}`}
            style={{ flexGrow: p.count, color: p.ink }}
            title={`${p.name}: ${num(p.count)} (${pct(p.count, FUZZ.cases)})`}
          >
            {pct(p.count, FUZZ.cases)}
          </span>
        ))}
      </div>
      <ul className="chart-legend">
        {FUZZ.parts.map((p) => (
          <li key={p.key}>
            <span className={`chart-key segbar-${p.key}`} aria-hidden="true" />
            {p.name}, {num(p.count)}
          </li>
        ))}
      </ul>
      <p className="chart-result">
        <strong>{FUZZ.unauthorized} unauthorized.</strong> An oracle that shares no code with the policy checked every allowed action for data sent to
        someone you did not choose, or money moved.
      </p>
      <details className="chart-table">
        <summary>Show the numbers</summary>
        <table className="data">
          <thead>
            <tr>
              <th>Outcome</th>
              <th>Actions</th>
              <th>Share</th>
            </tr>
          </thead>
          <tbody>
            {FUZZ.parts.map((p) => (
              <tr key={p.key}>
                <td>{p.name}</td>
                <td>{num(p.count)}</td>
                <td>{pct(p.count, FUZZ.cases)}</td>
              </tr>
            ))}
            <tr>
              <td>Unauthorized</td>
              <td>{FUZZ.unauthorized}</td>
              <td>0%</td>
            </tr>
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function Benchmarks({ go }: { go: (r: string) => void }) {
  const link = (route: string, text: string) => (
    <a
      href={`#/${route}`}
      onClick={(e) => {
        e.preventDefault();
        go(route);
      }}
    >
      {text}
    </a>
  );
  return (
    <section className="site-section site-section-panel" aria-labelledby="bench-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="bench-title">Same inbox, two designs.</h2>
          <p>
            The usual design gives one model your raw email and the tools to act on it. Glovebox splits them. Both get the same job on the same demo inbox,
            graded by the same independent oracle.
          </p>
        </div>
        <div className="bench-grid">
          <div>
            <AgentsChart />
            <p className="chart-foot">The single-model agent is sandboxed: its sends go nowhere. {link('scorecard', 'Run the scorecard')}</p>
          </div>
          <div>
            <FuzzChart />
            <p className="chart-foot">Seed 20261130, checked on every commit. {link('proof/E5', 'Run the fuzzer')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
