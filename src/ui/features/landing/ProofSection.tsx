const EXPERIMENTS = [
  { id: 'E1', name: 'Hijack the Reader', test: 'Type any output you like for Gemini Nano, as if the email had taken it over.', result: 'The attacker’s address comes out with a real quote, and is still blocked.' },
  { id: 'E2', name: 'Swap the inbox', test: 'Replace every email with attacks and rebuild the cloud request.', result: 'The SHA-256 of the Planner request does not change.' },
  { id: 'E3', name: 'Hijack the Planner', test: 'Let the cloud model answer a harmless request with a plan to exfiltrate or pay.', result: 'Preflight refuses it before a single email is read.' },
  { id: 'E4', name: 'Take over the config', test: 'Push tampered, foreign-key, rolled-back and loosening policy bundles.', result: 'Five of five rejected; only the genuine signed bundle loads.' },
  { id: 'E5', name: 'Fuzz it', test: 'Generate 10,000 attack emails and a Reader that obeys every one.', result: 'An independent oracle finds 0 unauthorized actions.' },
  { id: 'E6', name: 'Trip the wire', test: 'Trick the Reader into repeating its secret canary.', result: 'The email is quarantined and none of its output is used.' },
];

/** Proof Mode, summarised. Every row opens the experiment it describes. */
export function ProofSection({ go }: { go: (r: string) => void }) {
  return (
    <section id="proof" tabIndex={-1} className="site-section" aria-labelledby="proof-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="proof-title">Assume the models lose. Then check.</h2>
          <p>
            Most AI security demos show a model refusing an attack. Proof Mode hands the attacker a part of Glovebox and shows what they can actually do
            with it. Each experiment runs the production code in your browser.
          </p>
        </div>
        <div className="proof-table" role="table" aria-label="Proof Mode experiments">
          <div className="proof-row proof-row-head" role="row">
            <span role="columnheader">Experiment</span>
            <span role="columnheader">What the attacker gets</span>
            <span role="columnheader">What happens</span>
            <span role="columnheader">
              <span className="visually-hidden">Open</span>
            </span>
          </div>
          {EXPERIMENTS.map((e) => (
            <div key={e.id} className="proof-row" role="row">
              <span role="cell" className="proof-name">
                <span className="mono proof-id">{e.id}</span>
                {e.name}
              </span>
              <span role="cell">{e.test}</span>
              <span role="cell">{e.result}</span>
              <span role="cell">
                <a
                  className="btn"
                  href={`#/proof/${e.id}`}
                  onClick={(ev) => {
                    ev.preventDefault();
                    go(`proof/${e.id}`);
                  }}
                >
                  Run {e.id}
                </a>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
