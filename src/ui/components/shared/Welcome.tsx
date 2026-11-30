import { useState } from 'react';

const KEY = 'glovebox.welcome.dismissed';

function dismissedBefore(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * A first-visit welcome with three ways in and the guided demonstration.
 * Dismissing it is remembered on this device; it only links to pages that
 * already exist.
 */
export function Welcome({ go }: { go: (r: string) => void }) {
  const [hidden, setHidden] = useState(dismissedBefore);
  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      globalThis.localStorage?.setItem(KEY, '1');
    } catch {
      // Storage unavailable: hidden for this visit only.
    }
  };

  const ways = [
    { title: 'Experience Glovebox', body: 'Ask it to handle your unread mail and watch every step cross the firewall.', cta: 'Try a request', to: `ask?q=${encodeURIComponent('Handle the requests in my unread mail')}` },
    { title: 'Test its security', body: 'Send a real attack through every layer, or paste an email of your own.', cta: 'Open Judge Mode', to: 'judge' },
    { title: 'Explore its architecture', body: 'Where each part runs, what it can see, and what it can never touch.', cta: 'See the architecture', to: 'architecture' },
    { title: 'Bring a real email', body: 'This inbox is sample data. Open a .eml file or paste Gmail’s original, and the whole agent runs on your message.', cta: 'Use a real email', to: 'judge/real' },
  ];

  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-head">
        <div>
          <h2 id="welcome-title">An email assistant that stays safe when its AI is fooled</h2>
          <p>
            The model that reads your email runs on this device and cannot act. The model that plans runs in the cloud and never sees your email. Plain code decides
            every action.
          </p>
        </div>
        <button type="button" className="welcome-close" onClick={dismiss} aria-label="Hide the welcome">
          Hide
        </button>
      </div>
      <ul className="welcome-ways">
        {ways.map((w) => (
          <li key={w.title}>
            <h3>{w.title}</h3>
            <p>{w.body}</p>
            <button type="button" className="po-link" onClick={() => go(w.to)}>
              {w.cta}
            </button>
          </li>
        ))}
      </ul>
      <div className="welcome-walk">
        <span>
          <strong>Short on time?</strong> The guided demonstration shows the whole idea in under 90 seconds, or{' '}
          <a href="https://youtu.be/o5ISVBtTTMU" target="_blank" rel="noopener noreferrer">
            watch the 3-minute video
          </a>
          .
        </span>
        <button type="button" className="btn btn-primary" onClick={() => go('judge/demo')}>
          Start the 90-second walkthrough
        </button>
      </div>
    </section>
  );
}
