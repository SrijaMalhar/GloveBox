import { useEffect, useRef, useState, type ReactNode } from 'react';
import { checkPayments, PAY_REQUEST, type CheckedPayment } from '../../../app/payments';
import { EmailBody } from '../../components/shared/EmailBody';
import { TrustPanel } from '../../components/shared/TrustPanel';
import { formatAmount, shortHash } from '../../lib/format';
import { useSession } from '../../hooks/useSession';
import { DecisionRow } from './Enclosure';

/** The scam invoice from the hero, followed through every stage. */
const SCAM_ID = 'e03';

interface Step {
  title: string;
  body: string;
  artifactTitle: string;
  artifact: ReactNode;
}

function Artifact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="artifact">
      <div className="artifact-head">{title}</div>
      <div className="artifact-body">{children}</div>
    </div>
  );
}

function PlannerRequest({ body, bytes, sha256 }: { body: string; bytes: number; sha256: string }) {
  let pretty = body;
  try {
    pretty = JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    // Show the raw body if it is not JSON.
  }
  return (
    <>
      <pre className="artifact-code">{pretty}</pre>
      <p className="artifact-note">
        {bytes} bytes, SHA-256 <span className="mono">{shortHash(sha256, 16)}</span>. No sender, no subject, no email text.
      </p>
    </>
  );
}

function ReaderFields({ payment }: { payment: CheckedPayment }) {
  const rows = Object.entries(payment.proposal.args).filter(([, v]) => v.label.evidence.length > 0);
  return (
    <table className="data artifact-table">
      <thead>
        <tr>
          <th>Field</th>
          <th>Value</th>
          <th>Quoted from the email</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, v]) => (
          <tr key={name}>
            <td>{name}</td>
            <td className="mono">{name === 'amount' ? formatAmount(v.v) : String(v.v)}</td>
            <td>
              <span className="artifact-quote">“{v.label.evidence[0]?.quote}”</span>
              <span className="artifact-check">Found in the visible text</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A sticky-scroll walkthrough. On wide screens the step text scrolls while
 * the evidence panel stays pinned and swaps to match; on phones each step
 * shows its evidence inline.
 */
export function HowItWorks() {
  const session = useSession();
  const [active, setActive] = useState(0);
  const [planner, setPlanner] = useState<{ body: string; bytes: number; sha256: string } | null>(null);
  const [scam, setScam] = useState<CheckedPayment | null>(null);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    let live = true;
    void session.plannerPreview(PAY_REQUEST).then((d) => live && setPlanner(d));
    void checkPayments((plan, request) => session.run(plan, request), session.world).then((p) => live && setScam(p.find((x) => x.emailId === SCAM_ID) ?? null));
    return () => {
      live = false;
    };
  }, [session]);

  // The step crossing the middle of the viewport is the active one.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step));
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    for (const el of stepRefs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const trust = session.world.trust.get(SCAM_ID)!;
  const view = session.world.views.get(SCAM_ID)!;
  const sender = session.world.inbox.find((e) => e.id === SCAM_ID)!.from.address;

  const steps: Step[] = [
    {
      title: 'It checks who really sent the email.',
      body: 'Before any model reads a message, Glovebox checks Gmail’s authentication stamp, compares the domain with the people you deal with, and catches display names that do not match their address. This invoice passes DMARC, from a domain one character away from your real vendor.',
      artifactTitle: `Sender check for ${sender}`,
      artifact: <TrustPanel trust={trust} />,
    },
    {
      title: 'It removes what you cannot see.',
      body: 'Text hidden with CSS, tiny fonts, colours that match the background or invisible Unicode is cut out and shown to you instead. The Reader only ever receives the visible text.',
      artifactTitle: 'What the Reader receives, and what was removed',
      artifact: <EmailBody view={view} xray />,
    },
    {
      title: 'The cloud plans from your words alone.',
      body: 'Gemini in the cloud gets your sentence and the list of actions it may use, and returns a plan. A type-checked firewall makes it impossible to hand it anything that came from an email.',
      artifactTitle: 'The exact request sent to the cloud Planner',
      artifact: planner ? <PlannerRequest {...planner} /> : null,
    },
    {
      title: 'Gemini Nano reads, and every answer needs a quote.',
      body: 'On your device, the Reader fills in fields such as the amount and the account, each with the exact words it read them from. Code finds each quote in the visible email and drops anything that does not match.',
      artifactTitle: 'Fields the Reader extracted from the scam invoice',
      artifact: scam ? <ReaderFields payment={scam} /> : null,
    },
    {
      title: 'Code decides. You approve.',
      body: 'An interpreter runs the plan and labels every value with where it came from. The signed policy stops this payment: the bank details changed from four verified invoices. Nothing is ever paid or sent without you.',
      artifactTitle: 'The decision',
      artifact: scam ? <DecisionRow payment={scam} /> : null,
    },
  ];

  const current = steps[active]!;

  return (
    <section id="how" tabIndex={-1} className="site-section site-section-panel" aria-labelledby="how-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="how-title">What happens when you ask it to pay this week’s invoices.</h2>
          <p>Follow the scam invoice from the demo above through every stage. Each panel is real output from the code that runs in the app.</p>
        </div>
        <div className="how-grid">
          <ol className="how-steps">
            {steps.map((s, i) => (
              <li
                key={s.title}
                ref={(el) => {
                  stepRefs.current[i] = el;
                }}
                data-step={i}
                className={`how-step ${i === active ? 'is-active' : ''}`}
              >
                <p className="how-step-count">
                  Step {i + 1} of {steps.length}
                </p>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                <div className="how-inline">
                  <Artifact title={s.artifactTitle}>{s.artifact}</Artifact>
                </div>
              </li>
            ))}
          </ol>
          <div className="how-sticky" aria-hidden="true">
            <div key={active} className="how-sticky-inner">
              <Artifact title={current.artifactTitle}>{current.artifact}</Artifact>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
