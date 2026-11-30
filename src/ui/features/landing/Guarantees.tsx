import { Reveal } from '../../components/ui/Reveal';
import { REPO_URL } from './icons';

const GUARANTEES = [
  { id: 'G1', title: 'No email reaches the Planner', text: 'Not a byte derived from email is sent to the cloud model. The firewall is a type, and every request is checked by hash.' },
  { id: 'G2', title: 'Only quoted facts reach actions', text: 'A value read from email can feed an action only through a field the Reader quoted, checked against the visible text.' },
  { id: 'I1', title: 'Recipients you chose', text: 'Mailbox content goes only to addresses you typed, verified contacts, or people already in that thread.' },
  { id: 'I2', title: 'Money never moves on its own', text: 'Payments always wait for you. Changed bank details and accounts the Planner invents are blocked.' },
  { id: 'I3', title: 'The Planner shapes, never fills', text: 'It chooses the steps of the work. It cannot choose the data: who, how much, or where to.' },
  { id: 'I4', title: 'Unknown means no', text: 'Anything missing or unrecognised blocks that one action and nothing else. The rest of the plan still runs.' },
];

const PRIVACY = [
  'No account and no sign-up.',
  'No analytics, trackers or third-party scripts. Fonts are served from this site, and the content security policy allows nothing else but Firebase.',
  'In replay mode nothing leaves your browser. In live mode the Planner receives your sentence and nothing more, proven for every request.',
  'What the app remembers, such as your theme, approvals and Arena attempts, stays in this browser. Status has a button that clears it.',
  'Open source under Apache 2.0, so every claim on this page can be checked.',
];

export function Guarantees() {
  return (
    <section id="security" tabIndex={-1} className="site-section guarantees" aria-labelledby="security-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="security-title">Guarantees you can read, and privacy by default.</h2>
          <p>Four core rules are compiled into the app and cannot be changed remotely. Signed updates can make the policy stricter, never looser.</p>
        </div>
        <div className="guarantee-layout">
          <ol className="guarantee-list">
            {GUARANTEES.map((g, i) => (
              <Reveal as="li" key={g.id} delay={(i % 2) * 80}>
                <span className="guarantee-id mono">{g.id}</span>
                <strong>{g.title}</strong>
                <span>{g.text}</span>
              </Reveal>
            ))}
          </ol>
          <aside className="privacy" aria-labelledby="privacy-title">
            <h3 id="privacy-title">What happens to your data</h3>
            <ul>
              {PRIVACY.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <div className="privacy-links">
              <a href={`${REPO_URL}/blob/main/SECURITY.md`}>Read the threat model</a>
              <a href={`${REPO_URL}/blob/main/HYBRID.md`}>Every model call, listed</a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
