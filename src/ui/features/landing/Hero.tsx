import { KineticHeadline } from './KineticHeadline';
import { GitHubMark, REPO_URL, VIDEO_URL } from './icons';

export function Hero({ go, children }: { go: (r: string) => void; children?: React.ReactNode }) {
  return (
    <section className="site-hero" aria-labelledby="hero-title">
      <div className="site-container">
        <KineticHeadline id="hero-title" text="An email assistant that stays safe when its models don’t." />
        <div className="hero-grid">
          <div className="hero-copy">
            <p className="hero-lead">
              Glovebox splits the work in two. Gemini in the cloud plans from your words and never sees your mail. Gemini Nano on your device reads your
              mail and can never act. Plain code in between decides what is allowed.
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
              <a
                className="btn btn-lg"
                href="#/judge"
                onClick={(e) => {
                  e.preventDefault();
                  go('judge');
                }}
              >
                Judge Mode: run an attack
              </a>
              <a className="btn btn-lg" href={REPO_URL}>
                <GitHubMark size={16} />
                View the source
              </a>
              <a className="btn btn-lg" href={VIDEO_URL} target="_blank" rel="noopener noreferrer">
                Watch the 3-minute demo
              </a>
            </div>
            <dl className="hero-facts">
              <div>
                <dt>Runs in</dt>
                <dd>your browser, no sign-up</dd>
              </div>
              <div>
                <dt>Reads mail with</dt>
                <dd>Gemini Nano, on device</dd>
              </div>
              <div>
                <dt>Plans with</dt>
                <dd>Gemini in the cloud, words only</dd>
              </div>
            </dl>
          </div>
          <div className="hero-demo">{children}</div>
        </div>
      </div>
    </section>
  );
}
