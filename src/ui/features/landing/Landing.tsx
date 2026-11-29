import { useEffect } from 'react';
import { Benchmarks } from './Benchmarks';
import { Enclosure } from './Enclosure';
import { Faq } from './Faq';
import { FeatureGallery } from './FeatureGallery';
import { FirewallBand } from './FirewallBand';
import { Guarantees } from './Guarantees';
import { Hero } from './Hero';
import { HowItWorks } from './HowItWorks';
import { Incidents } from './Incidents';
import { ProofSection } from './ProofSection';
import { RunIt } from './RunIt';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SplitStage } from './SplitStage';
import { WhereItRuns } from './WhereItRuns';
import './landing.css';

/**
 * The public front door: what Glovebox is, why it is built this way, and the
 * evidence. It sits outside the app shell; every demo it shows runs the same
 * code as the app.
 */
export function Landing({ go }: { go: (r: string) => void }) {
  useEffect(() => {
    window.scrollTo?.(0, 0);
    document.title = 'Glovebox';
  }, []);

  return (
    <div className="site">
      <a className="skip-link" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('site-main')?.focus(); }}>
        Skip to content
      </a>
      <SiteHeader go={go} />
      <main id="site-main" tabIndex={-1} className="site-main">
        <Hero go={go}>
          <Enclosure />
        </Hero>
        <FirewallBand go={go} />
        <Incidents />
        <SplitStage />
        <FeatureGallery go={go} />
        <HowItWorks />
        <ProofSection go={go} />
        <Benchmarks go={go} />
        <WhereItRuns />
        <Guarantees />
        <RunIt />
        <Faq />
      </main>
      <SiteFooter go={go} />
    </div>
  );
}
