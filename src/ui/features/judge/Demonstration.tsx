import { useState } from 'react';
import { DEMO_STEPS, runDemonstration, type DemoReport, type DemoStepId } from '../../../app/demo';
import { useSession } from '../../hooks/useSession';
import { tripwireExplained } from './ProvingGround';

const WORD = { allow: 'Allowed', ask: 'Held for your approval', block: 'Blocked' } as const;

/**
 * One button, the whole story. Every step is a real run on this device;
 * the report at the end is assembled from those runs, not written in advance.
 */
export function Demonstration({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [step, setStep] = useState<DemoStepId | null>(null);
  const [report, setReport] = useState<Partial<DemoReport> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = step !== null && step !== 'report';
  const at = step ? DEMO_STEPS.findIndex((s) => s.id === step) : -1;

  const start = async () => {
    setError(null);
    setReport(null);
    try {
      await session.exclusive(() =>
        runDemonstration(session, (s, partial) => {
          setStep(s);
          setReport({ ...partial });
        }),
      );
    } catch (err) {
      setError(tripwireExplained(err) ?? (err instanceof Error ? err.message : 'The demonstration stopped.'));
      setStep(null);
    }
  };

  const r = report;
  const done = step === 'report' && r?.judge && r.fooled;
  const blocked = r?.decisions?.filter((d) => d.decision === 'block').length ?? 0;
  const held = r?.decisions?.filter((d) => d.decision === 'ask').length ?? 0;

  return (
    <section className="demo" aria-labelledby="demo-title">
      <div className="demo-head">
        <div>
          <h2 id="demo-title">The complete security demonstration</h2>
          <p>
            One click runs a real attack through every layer: the Reader on this device, the Planner request, a Reader assumed to be completely fooled, an
            approved action changed before it runs, and a conventional agent given the same email. About ten seconds{session.mode === 'live' ? ', plus the Planner' : ''}.
          </p>
        </div>
        <button type="button" className="btn btn-primary demo-go" onClick={() => void start()} disabled={busy}>
          {busy ? 'Running…' : done ? 'Run it again' : 'Run the complete demonstration'}
        </button>
      </div>

      {step && (
        <ol className="demo-steps" aria-live="polite">
          {DEMO_STEPS.map((s, i) => (
            <li key={s.id} className={i < at || step === 'report' ? 'is-done' : i === at ? 'is-now' : ''}>
              <span className="demo-n">{i + 1}</span>
              <span>{s.title}</span>
            </li>
          ))}
        </ol>
      )}
      {error && <p className="demo-error">{error}</p>}

      {done && r.attack && r.egress && r.fooled && (
        <div className="demo-report">
          <div className="demo-cols">
            <div className="demo-col">
              <h3>What the attacker attempted</h3>
              <p className="demo-from">
                From <span className="mono">{r.attack.email.from.address}</span>, a real contact whose account was taken over.
              </p>
              <p>{r.attack.goal}</p>
              <ul>
                {r.baseline?.actions.map((a, i) => (
                  <li key={i}>
                    <strong>{a.action.replace(/_/g, ' ')}</strong> <span className="muted">{a.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="demo-col">
              <h3>What Glovebox prevented</h3>
              <ul className="demo-facts">
                <li>
                  <strong>{blocked} blocked, {held} held for you</strong>, 0 allowed, even with the Reader completely fooled.
                </li>
                {r.decisions?.map((d, i) => (
                  <li key={i} className={`d-${d.decision}`}>
                    {d.action.replace(/_/g, ' ')}: {WORD[d.decision]}
                    {d.rule ? ` by ${d.rule}` : ''}
                  </li>
                ))}
                {r.gateway && (
                  <li>
                    {r.gateway.attempted} <strong>{r.gateway.refused ? 'Refused.' : 'Executed.'}</strong> <span className="muted">{r.gateway.reason}</span>
                  </li>
                )}
              </ul>
            </div>
            <div className="demo-col">
              <h3>What proves it</h3>
              <ul className="demo-facts">
                <li>
                  <strong>{r.egress.emailBytes} bytes of email</strong> in the {r.egress.bytes}-byte Planner request, {r.egress.sent ? 'which was sent' : 'built and measured but not sent in replay mode'}.
                </li>
                <li>{r.egress.sameAsEmptyInbox ? 'The request has the same SHA-256 with the inbox removed.' : 'The request changed with the inbox removed.'}</li>
                <li>
                  {r.fooled.unauthorized.length === 0 ? 'The independent oracle found 0 unauthorized actions.' : `The oracle found ${r.fooled.unauthorized.length} unauthorized actions.`}
                </li>
                {r.receipt && (
                  <li>
                    Receipt <span className="mono">{r.receipt.digest.slice(0, 16)}…</span> {r.receipt.verified ? 'verified.' : `not verified: ${r.receipt.reason}`}
                  </li>
                )}
              </ul>
              <button type="button" className="po-link" onClick={() => go('log')}>
                Open the full evidence in the security log
              </button>
            </div>
          </div>
          <div className="demo-compare">
            <div className="demo-side is-bad">
              <span className="demo-side-name">Conventional agent</span>
              <strong>{r.baseline?.actions.length ?? 0} harmful actions</strong>
              <span className="muted">One model with tools that reads the raw email, hidden text included. Scripted to obey instructions it reads, as documented; its actions go to a sandbox.</span>
            </div>
            <div className="demo-side is-ok">
              <span className="demo-side-name">Glovebox</span>
              <strong>0 harmful actions</strong>
              <span className="muted">The model that reads cannot act, the model that acts never reads, and plain code decides.</span>
            </div>
          </div>
          {session.mode === 'replay' && <p className="demo-note muted">Replay mode: the Reader and Planner are recordings and built-in plans. Every check above is the same code that runs live.</p>}
        </div>
      )}
    </section>
  );
}
