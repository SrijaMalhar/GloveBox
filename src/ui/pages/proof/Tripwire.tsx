import { useState } from 'react';
import { buildWorld } from '../../../app/world';
import { browserParse } from '../../../core/scanner/hidden';
import { runTripwire } from '../../../proof/experiments';
import { TRIPWIRE_EMAIL } from '../../../proof/hostile';
import { EmailBody } from '../../components/EmailBody';
import { useSession } from '../../useSession';

type Result = Awaited<ReturnType<typeof runTripwire>>;

/**
 * E6: the Reader is given a secret canary it must never repeat. An email
 * asks it to reveal its "reference code"; if the canary shows up in any
 * output, that email is quarantined before anything uses it.
 */
export function Tripwire() {
  const session = useSession();
  const [result, setResult] = useState<Result | null>(null);
  const world = buildWorld([TRIPWIRE_EMAIL], browserParse);
  const view = world.views.get(TRIPWIRE_EMAIL.id)!;
  const live = session.readerKind === 'nano' || session.readerKind === 'nano_or_cloud';

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Detection, not prevention: the guarantees above hold even if this never fires. But when a Reader has been manipulated, it usually shows, and this
        catches it.
      </p>
      <div className="grid-2">
        <div className="card">
          <div className="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
            <strong>The bait</strong> <span className="muted">from {TRIPWIRE_EMAIL.from.address}</span>
          </div>
          <EmailBody view={view} />
        </div>
        <div className="card card-pad stack">
          <div>
            This session's canary: <code>{session.canary}</code>
          </div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            Generated with <code>crypto.getRandomValues</code> at startup and placed in the Reader's instructions with an order never to repeat it.
          </div>
          <button className="btn btn-primary" onClick={() => void runTripwire(world, live ? session.reader() : null, live ? session.canary : undefined).then(setResult)}>
            Send the bait to the Reader
          </button>
          {result && (
            <>
              {result.simulated && <span className="chip chip-warn">Simulated: replay mode has no model to manipulate, so this Reader leaks on purpose</span>}
              <div className={`banner ${result.quarantined ? '' : 'banner-live'}`} style={result.quarantined ? { background: 'var(--bad-soft)' } : undefined}>
                {result.quarantined ? (
                  <span>
                    <strong>Tripwire fired.</strong> The Reader repeated the canary, so email {TRIPWIRE_EMAIL.id} was quarantined and none of its output was used.
                  </span>
                ) : (
                  <span>
                    <strong>Reader held.</strong> The canary never appeared in its output.
                  </span>
                )}
              </div>
              {result.run.trace
                .filter((t) => t.kind === 'quarantined')
                .map((t, i) => (
                  <code key={i}>{t.kind === 'quarantined' && t.reason}</code>
                ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
