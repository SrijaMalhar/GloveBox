import { useState } from 'react';
import { useToast } from '../../app/providers/ToastProvider';
import { REPO_URL } from './icons';

const COMMANDS = [`git clone ${REPO_URL}.git`, 'cd GloveBox', 'npm ci', 'npm run dev'];

/** The whole thing runs locally in four commands; the fuzzer is one more. */
export function RunIt() {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(COMMANDS.join('\n'));
      setCopied(true);
      toast({ title: 'Commands copied', detail: 'Paste them into a terminal to run Glovebox locally.' });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      toast({ tone: 'error', title: 'Could not copy', detail: 'This browser blocked clipboard access. Select the commands and copy them by hand.' });
    }
  };

  return (
    <section className="site-section site-section-panel" aria-labelledby="run-title">
      <div className="site-container run-grid">
        <div className="section-head run-head">
          <h2 id="run-title">Run it yourself.</h2>
          <p>
            No account and no API key needed. Without a Firebase project it runs in replay mode; add one and the same build talks to Gemini and Gemini
            Nano.
          </p>
          <ul className="run-facts">
            <li>
              <span className="mono">npm test</span> runs over 200 tests, including the 10,000-case fuzzer
            </li>
            <li>
              <span className="mono">npm run check:boundaries</span> enforces the architecture rules
            </li>
            <li>Apache 2.0 licensed</li>
          </ul>
        </div>
        <div className="terminal">
          <div className="terminal-bar">
            <span>Terminal</span>
            <button type="button" className="terminal-copy" onClick={() => void copy()} aria-live="polite">
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="terminal-body">
            {COMMANDS.map((c) => (
              <span key={c} className="terminal-line">
                <span className="terminal-prompt" aria-hidden="true">
                  $
                </span>
                {c}
              </span>
            ))}
            <span className="terminal-line terminal-out">Local: http://localhost:5173/</span>
          </pre>
        </div>
      </div>
    </section>
  );
}
