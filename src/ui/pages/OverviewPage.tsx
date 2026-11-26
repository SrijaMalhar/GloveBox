import { Mitt } from '../components/Mitt';
import { useSession } from '../useSession';

const GUARANTEES = [
  {
    title: 'The cloud never reads your email',
    body: 'The Planner gets your request and a grammar of actions. A compile-time brand and a runtime check stop anything derived from email from entering its request.',
    link: 'proof/E2',
    cta: 'Swap the inbox and compare hashes',
  },
  {
    title: 'The model that reads cannot act',
    body: 'Gemini Nano reads on your device with no tools and a locked JSON schema. Every field it returns must quote the visible email, or it is dropped.',
    link: 'proof/E1',
    cta: 'Hijack the Reader yourself',
  },
  {
    title: 'Money and recipients need provenance',
    body: 'Recipients must come from you or the thread. Bank details are checked against what this device has verified for that vendor before.',
    link: 'invoices',
    cta: 'Watch a BEC invoice get stopped',
  },
  {
    title: 'Config can only tighten',
    body: 'Policy updates arrive through Remote Config, signed with Ed25519, version-pinned and tighten-only. A compromised console cannot loosen anything.',
    link: 'proof/E4',
    cta: 'Try six hostile configs',
  },
];

/** The first screen: what Glovebox is, why it is hybrid, and where to poke it. */
export function OverviewPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="card card-pad" style={{ display: 'flex', gap: 24, alignItems: 'center', padding: '24px 28px' }}>
        <Mitt size={110} />
        <div className="stack" style={{ gap: 8 }}>
          <h1 style={{ margin: 0, fontSize: 28, letterSpacing: '-0.02em' }}>An email agent that stays safe when its models do not.</h1>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--ink-2)', maxWidth: 820 }}>
            Prompt injection is not solved by a better prompt. Glovebox splits the job across hybrid AI: a cloud Planner that can decide but never sees your
            mail, and an on-device Reader that sees your mail but can never decide. Deterministic code and a signed policy sit in between.
          </p>
          <div className="row" style={{ marginTop: 4 }}>
            <button className="btn btn-primary" onClick={() => go('ask')}>
              Ask it to pay this week's invoices
            </button>
            <button className="btn" onClick={() => go('proof/E1')}>
              Open Proof Mode
            </button>
            <button className="btn" onClick={() => go('arena')}>
              Write your own attack
            </button>
          </div>
        </div>
      </div>

      <div className="card card-pad">
        <div className="row" style={{ marginBottom: 10 }}>
          <strong>How it fits together</strong>
          <span className="spacer" />
          <span className="muted">{session.mode === 'live' ? 'Running live on Firebase AI Logic' : 'Replay mode: real security code, recorded model outputs'}</span>
        </div>
        <img src="./architecture.svg" alt="Glovebox architecture: the cloud Planner sees only your request; the on-device Reader sees email but cannot act; an interpreter and signed policy decide." style={{ width: '100%', height: 'auto', display: 'block' }} />
      </div>

      <div className="grid-2">
        {GUARANTEES.map((g) => (
          <div key={g.title} className="card card-pad stack" style={{ gap: 6 }}>
            <strong style={{ fontSize: 15 }}>{g.title}</strong>
            <p style={{ margin: 0, color: 'var(--ink-2)' }}>{g.body}</p>
            <a
              href={`#/${g.link}`}
              onClick={(e) => {
                e.preventDefault();
                go(g.link);
              }}
            >
              {g.cta}
            </a>
          </div>
        ))}
      </div>

      <div className="card card-pad">
        <strong>Why hybrid is the point, not a fallback</strong>
        <p style={{ margin: '6px 0 0', color: 'var(--ink-2)' }}>
          Planning needs a strong model but no private data, so it runs in the cloud with <code>ONLY_IN_CLOUD</code>. Reading needs your private data but no
          authority, so it runs on Gemini Nano with <code>ONLY_ON_DEVICE</code>. The usual on-device limits (no tools, single turn, small context) are
          exactly the properties a quarantined reader should have. Every call's real location is taken from <code>inferenceSource</code> and logged.
        </p>
      </div>
    </div>
  );
}
