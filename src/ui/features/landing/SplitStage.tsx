import type { CSSProperties } from 'react';
import { Reveal } from '../../components/ui/Reveal';
import { useInView } from '../../hooks/useInView';

const EMAILS = [
  // Two lanes; packets in the same lane run half a cycle apart, so they never meet.
  { label: 'URGENT: Updated bank details', x: 3, delay: 0 },
  { label: 'Quarterly audit: action required', x: 25, delay: 1.6 },
  { label: 'Design Digest #148', x: 3, delay: 3.2 },
  { label: 'Quick favour', x: 25, delay: 4.8 },
];

/**
 * The idea, drawn and running. Email rises from the inbox and stops at the
 * egress firewall. Only your words pass through the port to the Planner, and
 * only a plan comes back. The loop pauses whenever the stage is off screen.
 */
export function SplitStage() {
  const [ref, playing] = useInView<HTMLDivElement>({ once: false, threshold: 0.2, rootMargin: '0px' });
  return (
    <section className="site-section split" aria-labelledby="split-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="split-title">Split the agent, so a hijack has nothing to grab.</h2>
          <p>
            The model that plans never sees your mail. The model that reads your mail can never act. Between them, plain code checks every value against
            where it came from.
          </p>
        </div>

        <div className={`wallstage ${playing ? 'is-playing' : ''}`} ref={ref} role="img" aria-label="Diagram: emails stop at the egress firewall; only your words reach the cloud Planner, and only a plan comes back to this device.">
          <div className="stage-cloud">
            <span className="stage-zone">Cloud</span>
            <div className="stage-box stage-planner">
              <strong>Planner</strong>
              <span>Gemini, in the cloud. Sees your words and the list of allowed actions.</span>
            </div>
          </div>
          <div className="stage-wall">
            <span className="stage-wall-name">Egress firewall</span>
            <span className="stage-port" />
            <span className="stage-wall-rule">Nothing derived from email may pass</span>
          </div>
          <div className="stage-device">
            <span className="stage-zone">This device</span>
            <div className="stage-box stage-inbox">
              <strong>Your inbox</strong>
              <span>Read by Gemini Nano, which has no tools.</span>
            </div>
            <div className="stage-box stage-code">
              <strong>Interpreter and policy</strong>
              <span>Plain code. Allow, ask or block.</span>
            </div>
          </div>

          {EMAILS.map((e) => (
            <div key={e.label} className={`track track-email ${e.x > 10 ? 'lane-b' : ''}`} style={{ '--x': `${e.x}%`, '--d': `${e.delay}s` } as CSSProperties} aria-hidden="true">
              <span className="pkt pkt-email">
                <span className="pkt-label">{e.label}</span>
                <span className="pkt-stop">stopped</span>
              </span>
            </div>
          ))}
          <div className="track track-words" aria-hidden="true">
            <span className="pkt pkt-words">your words only</span>
          </div>
          <div className="track track-plan" aria-hidden="true">
            <span className="pkt pkt-plan">a plan, no data</span>
          </div>
        </div>

        <ol className="split-points">
          <Reveal as="li" delay={0}>
            <strong>The Planner plans from your words.</strong>
            <span>Pinned to the cloud with ONLY_IN_CLOUD. A type-checked firewall makes it impossible to hand it anything that came from an email.</span>
          </Reveal>
          <Reveal as="li" delay={90}>
            <strong>The Reader reads, and cannot act.</strong>
            <span>Gemini Nano on this device, with no tools and a fixed output shape. Every field it returns must quote the visible email.</span>
          </Reveal>
          <Reveal as="li" delay={180}>
            <strong>Plain code decides.</strong>
            <span>An interpreter runs the plan and labels every value with where it came from. Four core rules decide allow, ask or block.</span>
          </Reveal>
        </ol>
      </div>
    </section>
  );
}
