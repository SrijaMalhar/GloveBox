import { GitHubMark, REPO_URL } from './icons';

export function Hero({ go, children }: { go: (r: string) => void; children?: React.ReactNode }) {
  return (
    <section className="site-hero" aria-labelledby="hero-title">
      <div className="site-container hero-copy">
        <p className="hero-pill">
          <span className="lamp lamp-amber" aria-hidden="true" />
          Built for #BuildHybridAI 2026 on Firebase AI Logic
        </p>
        <h1 id="hero-title">An email assistant that stays safe when its models don’t.</h1>
        <p className="hero-lead">
          Glovebox splits the work in two. Gemini in the cloud plans from your words and never sees your mail. Gemini Nano on your device reads your mail
          and can never act. Plain code in between decides what is allowed.
        </p>
        <div className="hero-actions">
          <a
            className="btn btn-primary btn-lg"
            href="#/ask"
            onClick={(e) => {
              e.preventDefault();
              go('ask');
            }}
          >
            Try it on a sample inbox
          </a>
          <a className="btn btn-lg" href={REPO_URL}>
            <GitHubMark size={16} />
            View the source
          </a>
        </div>
        <p className="hero-note">Runs in your browser. No sign-up, no mailbox access.</p>
      </div>
      {children}
    </section>
  );
}
