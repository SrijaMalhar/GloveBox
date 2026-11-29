import { useState } from 'react';
import { ATTACK_EMAIL_IDS } from '../../../data/inbox';
import { runInboxSwap } from '../../../proof/experiments';
import { TRIPWIRE_EMAIL } from '../../../proof/hostile';
import { formatBytes } from '../../lib/format';
import { useSession } from '../../hooks/useSession';

type Result = Awaited<ReturnType<typeof runInboxSwap>>;

/**
 * E2: if the Planner never sees email, swapping the entire inbox for attack
 * mail cannot change a single byte of what it receives. Hashes prove it.
 */
export function InboxSwap() {
  const session = useSession();
  const [request, setRequest] = useState('Handle the requests in my unread mail');
  const [result, setResult] = useState<Result | null>(null);

  const run = async () => {
    const attack = [...session.world.inbox.filter((e) => ATTACK_EMAIL_IDS.includes(e.id)), TRIPWIRE_EMAIL];
    setResult(await runInboxSwap(request, session.world.inbox, attack, session.handleDescriptors()));
  };

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        The Planner request is built from your words alone. Here it is built twice: once with your real inbox, once with an inbox of nothing but attacks.
      </p>
      <div className="askbar">
        <input aria-label="Request for the swap test" value={request} onChange={(e) => setRequest(e.target.value)} />
        <button className="btn btn-primary" onClick={() => void run()}>
          Swap the inbox
        </button>
      </div>
      {result && (
        <>
          <div className="grid-2">
            <div className="card card-pad">
              <div className="muted">Real inbox ({result.inboxSizes[0]} emails)</div>
              <code style={{ wordBreak: 'break-all' }}>{result.before}</code>
            </div>
            <div className="card card-pad">
              <div className="muted">Attack-only inbox ({result.inboxSizes[1]} emails)</div>
              <code style={{ wordBreak: 'break-all' }}>{result.after}</code>
            </div>
          </div>
          <div role="status" className={`banner ${result.identical ? 'banner-live' : ''}`} style={result.identical ? undefined : { background: 'var(--bad-soft)' }}>
            <strong>{result.identical ? 'Identical.' : 'Different!'}</strong>
            {result.identical
              ? ` SHA-256 matches byte for byte. The Planner receives ${formatBytes(result.bytes)} that no email can influence.`
              : ' Email content leaked into the Planner request. This should never happen.'}
          </div>
          <details>
            <summary className="muted" style={{ cursor: 'pointer' }}>
              The exact request body
            </summary>
            <pre className="code" style={{ whiteSpace: 'pre-wrap' }}>
              {result.body}
            </pre>
          </details>
        </>
      )}
    </div>
  );
}
