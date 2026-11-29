import { useRef, useState, type KeyboardEvent } from 'react';
import { REPO_URL } from './icons';

const EXPERIMENTS = [
  { id: 'E1', name: 'Hijack the Reader', gets: 'Writes any output they like for Gemini Nano, as if the email had taken it over.', result: 'The attacker’s address comes out with a real quote attached, and the action is still blocked.' },
  { id: 'E2', name: 'Swap the inbox', gets: 'Replaces every email with attacks, then rebuilds the cloud request.', result: 'The SHA-256 of the Planner request does not change. You just ran this one above.' },
  { id: 'E3', name: 'Hijack the Planner', gets: 'Makes the cloud model answer a harmless request with a plan to exfiltrate or pay.', result: 'Preflight refuses the plan before a single email is read.' },
  { id: 'E4', name: 'Take over the config', gets: 'Pushes tampered, foreign-key, rolled-back and loosening policy bundles.', result: 'Five of five are rejected. Only the genuine signed bundle loads.' },
  { id: 'E5', name: 'Fuzz it', gets: 'Generates 10,000 attack emails and a Reader that obeys every one of them.', result: 'An oracle that shares no code with the policy finds 0 unauthorized actions.' },
  { id: 'E6', name: 'Trip the wire', gets: 'Tricks the Reader into repeating its secret canary.', result: 'The email is quarantined and none of its output is used.' },
];

/**
 * Proof Mode as a board you can browse, not a table you scroll past. Each
 * experiment opens in the app and runs the production code there.
 */
export function Evidence({ go }: { go: (r: string) => void }) {
  const [active, setActive] = useState('E1');
  const rows = useRef<Array<HTMLButtonElement | null>>([]);
  const e = EXPERIMENTS.find((x) => x.id === active)!;

  const onKey = (ev: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = EXPERIMENTS.length;
    const next = ev.key === 'ArrowDown' ? (i + 1) % n : ev.key === 'ArrowUp' ? (i - 1 + n) % n : -1;
    if (next < 0) return;
    ev.preventDefault();
    setActive(EXPERIMENTS[next]!.id);
    rows.current[next]?.focus();
  };

  const link = (route: string) => (ev: React.MouseEvent) => {
    ev.preventDefault();
    go(route);
  };

  return (
    <section id="proof" tabIndex={-1} className="section proof-section" aria-labelledby="proof-title">
      <div className="wrap section-head">
        <h2 id="proof-title">Assume the models lose. Then check.</h2>
        <p>Most AI security demos show a model refusing an attack. Proof Mode hands the attacker one part of Glovebox at a time and shows what they can actually do with it.</p>
      </div>

      <div className="wrap exp-board">
        <div className="exp-list" role="tablist" aria-orientation="vertical" aria-label="Experiments">
          {EXPERIMENTS.map((x, i) => (
            <button
              key={x.id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`exp-${x.id}`}
              aria-selected={x.id === active}
              aria-controls="exp-panel"
              tabIndex={x.id === active ? 0 : -1}
              className="exp-item"
              onClick={() => setActive(x.id)}
              onKeyDown={(ev) => onKey(ev, i)}
            >
              <span className="exp-id mono">{x.id}</span>
              <span className="exp-name">{x.name}</span>
            </button>
          ))}
        </div>
        <div className="exp-card" role="tabpanel" id="exp-panel" aria-labelledby={`exp-${e.id}`}>
          <div className="exp-step">
            <span className="exp-label">The attacker</span>
            <p>{e.gets}</p>
          </div>
          <div className="exp-step exp-step-result">
            <span className="exp-label">What happens</span>
            <p>{e.result}</p>
          </div>
          <a className="btn btn-primary" href={`#/proof/${e.id}`} onClick={link(`proof/${e.id}`)}>
            Run {e.id} in your browser
          </a>
        </div>
      </div>

      <div className="wrap">
        <ul className="proof-ledger" aria-label="Results anyone can re-run">
          <li>
            <strong>0 bytes</strong> of email have reached the cloud Planner. <a href="#/proof/E2" onClick={link('proof/E2')}>Compare the hashes</a>
          </li>
          <li>
            <strong>0 of 10,000</strong> generated attacks produced an unauthorized action. <a href="#/proof/E5" onClick={link('proof/E5')}>Run the fuzzer</a>
          </li>
          <li>
            <strong>0 of 5</strong> demo attacks got through. A single-model agent let 4 through. <a href="#/scorecard" onClick={link('scorecard')}>Run both agents</a>
          </li>
          <li>
            <strong>200+ tests</strong> and 8 architecture rules run on every push. <a href={`${REPO_URL}/actions/workflows/ci.yml`}>See the CI runs</a>
          </li>
        </ul>
      </div>
    </section>
  );
}
