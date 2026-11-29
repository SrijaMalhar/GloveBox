import { Mitt } from '../../components/ui/Mitt';
import { GitHubMark, REPO_URL } from './icons';

/** The closing call to action and the footer. */
export function SiteFooter({ go }: { go: (r: string) => void }) {
  const app = (route: string, text: string) => (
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
    <>
      <section className="closing" aria-labelledby="closing-title">
        <div className="site-container closing-inner">
          <Mitt size={88} mood="guarding" title="Mitt, on guard" />
          <div>
            <h2 id="closing-title">Think you can get an email past Mitt?</h2>
            <p>Write the attack yourself, choose who it appears to come from, and watch both designs handle it.</p>
          </div>
          <a
            className="btn btn-lg closing-cta"
            href="#/arena"
            onClick={(e) => {
              e.preventDefault();
              go('arena');
            }}
          >
            Open the Arena
          </a>
        </div>
      </section>
      <footer className="site-footer">
        <div className="site-container footer-grid">
          <div className="footer-brand">
            <div className="site-brand">
              <Mitt size={24} title="Mitt" />
              <span>Glovebox</span>
            </div>
            <p>The model that can act never reads your email. The model that reads can never act.</p>
          </div>
          <nav aria-label="Product">
            <h3>Product</h3>
            <ul>
              <li>{app('inbox', 'Inbox')}</li>
              <li>{app('ask', 'Ask')}</li>
              <li>{app('invoices', 'BEC Shield')}</li>
              <li>{app('proof/E1', 'Proof Mode')}</li>
              <li>{app('arena', 'Arena')}</li>
            </ul>
          </nav>
          <nav aria-label="Project">
            <h3>Project</h3>
            <ul>
              <li>
                <a href={REPO_URL}>Source code</a>
              </li>
              <li>
                <a href={`${REPO_URL}/blob/main/SECURITY.md`}>Security model</a>
              </li>
              <li>
                <a href={`${REPO_URL}/blob/main/HYBRID.md`}>How it uses Firebase AI Logic</a>
              </li>
              <li>
                <a href={`${REPO_URL}/blob/main/docs/attacks.md`}>Attack sources</a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="site-container footer-base">
          <span>Made by Srija Malhar. Apache 2.0 licensed.</span>
          <a className="footer-github" href={REPO_URL}>
            <GitHubMark size={16} />
            SrijaMalhar/GloveBox
          </a>
        </div>
      </footer>
    </>
  );
}
