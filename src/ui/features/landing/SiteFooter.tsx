import { useState } from 'react';
import { Mitt } from '../../components/ui/Mitt';
import { GitHubMark, REPO_URL } from './icons';

const COMMANDS = ['git clone https://github.com/SrijaMalhar/GloveBox.git', 'cd GloveBox', 'npm ci', 'npm run dev'];

/** Run it yourself, and the footer. */
export function SiteFooter({ go }: { go: (r: string) => void }) {
  const [copied, setCopied] = useState(false);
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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(COMMANDS.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <footer className="site-footer">
      <div className="wrap footer-run">
        <div>
          <h2>Run it yourself.</h2>
          <p>No account and no API key. Without a Firebase project it runs in replay mode; add one and the same build talks to Gemini and Gemini Nano.</p>
        </div>
        <div className="terminal">
          <div className="terminal-head">
            <span>Terminal</span>
            <button type="button" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre>
            {COMMANDS.map((c) => (
              <span key={c} className="terminal-line">
                <span className="terminal-prompt" aria-hidden="true">
                  ${' '}
                </span>
                {c}
              </span>
            ))}
          </pre>
        </div>
      </div>

      <div className="wrap footer-grid">
        <div className="footer-brand">
          <div className="site-brand">
            <Mitt size={24} title="Mitt" />
            <span>Glovebox</span>
          </div>
          <p>The model that can act never reads your email. The model that reads can never act.</p>
        </div>
        <nav aria-label="App">
          <h3>App</h3>
          <ul>
            <li>{app('inbox', 'Inbox')}</li>
            <li>{app('ask', 'Ask')}</li>
            <li>{app('invoices', 'BEC Shield')}</li>
            <li>{app('proof/E1', 'Proof Mode')}</li>
          </ul>
        </nav>
        <nav aria-label="Tools">
          <h3>Tools</h3>
          <ul>
            <li>{app('inspect', 'Inspect')}</li>
            <li>{app('radar', 'Lookalike Radar')}</li>
            <li>{app('arena', 'Arena')}</li>
            <li>{app('scorecard', 'Scorecard')}</li>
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
      <div className="wrap footer-base">
        <span>Made by Srija Malhar. Apache 2.0 licensed.</span>
        <a className="footer-github" href={REPO_URL}>
          <GitHubMark size={16} />
          SrijaMalhar/GloveBox
        </a>
      </div>
    </footer>
  );
}
