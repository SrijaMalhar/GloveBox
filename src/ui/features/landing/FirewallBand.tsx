import { useCountUp } from '../../hooks/useCountUp';
import { useInView } from '../../hooks/useInView';
import { REPO_URL } from './icons';

function Count({ to, start, format = (n: number) => n.toLocaleString('en-US') }: { to: number; start: boolean; format?: (n: number) => string }) {
  const n = useCountUp(to, start);
  return <>{format(n)}</>;
}

/**
 * The wall from the app, drawn across the page: results anyone can re-run,
 * each linked to the place that produces it. Numbers count up once, when the
 * band scrolls into view.
 */
export function FirewallBand({ go }: { go: (r: string) => void }) {
  const [ref, inView] = useInView<HTMLElement>({ threshold: 0.3 });
  const link = (route: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    go(route);
  };
  return (
    <section className="band" ref={ref} aria-label="Results you can check">
      <div className="band-wall">
        <div className="site-container band-wall-inner">
          <span className="band-port" aria-hidden="true" />
          <span className="band-name">Egress firewall</span>
          <span className="band-note">Every number below is produced by code in the repository and re-checked on every commit.</span>
        </div>
      </div>
      <div className="site-container band-grid">
        <div className="band-stat">
          <p className="band-value">
            <Count to={0} start={inView} /> <span className="band-unit">B</span>
          </p>
          <p className="band-label">of email reached the cloud Planner. Each request is rebuilt with an empty inbox and must hash the same.</p>
          <a href="#/proof/E2" onClick={link('proof/E2')}>
            Compare the hashes
          </a>
        </div>
        <div className="band-stat">
          <p className="band-value">0</p>
          <p className="band-label">
            unauthorized actions in <strong className="mono"><Count to={10000} start={inView} /></strong> generated attacks, judged by an oracle that
            shares no code with the policy.
          </p>
          <a href="#/proof/E5" onClick={link('proof/E5')}>
            Run the fuzzer
          </a>
        </div>
        <div className="band-stat">
          <p className="band-value">
            0 <span className="band-unit">of 5</span>
          </p>
          <p className="band-label">
            demo attacks got an action through. The same inbox took over a single-model agent <strong className="mono"><Count to={4} start={inView} /></strong> times.
          </p>
          <a href="#/scorecard" onClick={link('scorecard')}>
            Run both agents
          </a>
        </div>
        <div className="band-stat">
          <p className="band-value">
            <Count to={200} start={inView} />
            <span className="band-unit">+</span>
          </p>
          <p className="band-label">tests and 8 architecture rules that prove they can fail, run on every push.</p>
          <a href={`${REPO_URL}/actions/workflows/ci.yml`}>See the CI runs</a>
        </div>
      </div>
    </section>
  );
}
