import { useEffect } from 'react';
import { Evidence } from './Evidence';
import { Faq } from './Faq';
import { Hero } from './Hero';
import { Seal } from './Seal';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { Tools } from './Tools';
import './landing.css';

/**
 * The public front door. Every section is something to use, not something to
 * read: an email under a UV lamp, the egress wall with your own request going
 * through it, the experiments, and tools for your own mail. Each one runs the
 * same code as the app.
 */
export function Landing({ go }: { go: (r: string) => void }) {
  useEffect(() => {
    window.scrollTo?.(0, 0);
    document.title = 'Glovebox';
  }, []);

  return (
    <div className="site">
      <a
        className="skip-link"
        href="#/"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('site-main')?.focus();
        }}
      >
        Skip to content
      </a>
      <SiteHeader go={go} />
      <main id="site-main" tabIndex={-1} className="site-main">
        <Hero go={go} />
        <Seal />
        <Evidence go={go} />
        <Tools go={go} />
        <Faq />
      </main>
      <SiteFooter go={go} />
    </div>
  );
}
