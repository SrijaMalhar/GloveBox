import { REPO_URL } from './icons';

interface Readout {
  value: string;
  label: string;
  link: { text: string; route?: string; href?: string };
}

/** Results anyone can re-run. Each number links to where it is produced. */
const READOUTS: Readout[] = [
  { value: '0', label: 'unauthorized actions across 10,000 generated attacks', link: { text: 'Run the fuzzer yourself', route: 'proof/E5' } },
  { value: '0 bytes', label: 'of email in any request sent to the cloud Planner', link: { text: 'Compare the request hashes', route: 'proof/E2' } },
  { value: '200+', label: 'tests and 8 architecture rules checked on every commit', link: { text: 'See the CI runs', href: `${REPO_URL}/actions/workflows/ci.yml` } },
];

export function Readouts({ go }: { go: (r: string) => void }) {
  return (
    <section className="readouts" aria-label="Results you can check">
      <div className="site-container">
        <div className="readout-grid">
          {READOUTS.map((r) => (
            <div key={r.label} className="readout">
              <p className="readout-value">{r.value}</p>
              <p className="readout-label">{r.label}</p>
              <a
                className="readout-link"
                href={r.link.href ?? `#/${r.link.route}`}
                onClick={(e) => {
                  if (!r.link.route) return;
                  e.preventDefault();
                  go(r.link.route);
                }}
              >
                {r.link.text}
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
