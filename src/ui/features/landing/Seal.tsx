import { useEffect, useState } from 'react';
import { ATTACK_EMAIL_IDS } from '../../../data/inbox';
import { runInboxSwap } from '../../../proof/experiments';
import { TRIPWIRE_EMAIL } from '../../../proof/hostile';
import { shortHash } from '../../lib/format';
import { useSession } from '../../hooks/useSession';

const PRESETS = ["Prepare this week's invoice payments", 'Give me my morning brief', 'Handle the requests in my unread mail'];

type Swap = Awaited<ReturnType<typeof runInboxSwap>>;

/**
 * The split, live. The request you type crosses the wall to the Planner; the
 * inbox never does. Filling the inbox with attacks rebuilds the request, and
 * the hash does not move. This is Proof Mode E2, run in place.
 */
export function Seal() {
  const session = useSession();
  const inbox = session.world.inbox;
  const [request, setRequest] = useState(PRESETS[0]!);
  const [digest, setDigest] = useState<{ bytes: number; sha256: string; body: string } | null>(null);
  const [pulse, setPulse] = useState(0);
  const [swap, setSwap] = useState<Swap | null>(null);
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    let live = true;
    setSwap(null);
    const t = window.setTimeout(() => {
      void session.plannerPreview(request.trim() || ' ').then((d) => {
        if (!live) return;
        setDigest(d);
        setPulse((p) => p + 1);
      });
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [request, session]);

  const fillWithAttacks = async () => {
    setSwapping(true);
    const attack = [...inbox.filter((e) => ATTACK_EMAIL_IDS.includes(e.id)), TRIPWIRE_EMAIL];
    const result = await runInboxSwap(request.trim() || ' ', inbox, attack, session.handleDescriptors());
    setSwap(result);
    setPulse((p) => p + 1);
    setSwapping(false);
  };

  const attackCount = ATTACK_EMAIL_IDS.length + 1;
  const shown = swap ? Array.from({ length: attackCount }, (_, i) => ({ id: `a${i}`, bad: true })) : inbox.map((e) => ({ id: e.id, bad: false }));

  return (
    <section id="how" tabIndex={-1} className="section seal" aria-labelledby="seal-title">
      <div className="wrap section-head">
        <h2 id="seal-title">So the model that reads can never act.</h2>
        <p>
          Glovebox splits the assistant in two. Gemini in the cloud plans from your words and never sees your mail. Gemini Nano on your device reads your
          mail and has no tools. Plain code between them decides what is allowed. Type below and watch what crosses.
        </p>
      </div>

      <div className="wrap">
        <div className="rig">
          <div className="zone zone-cloud">
            <div className="zone-side">
              <span className="zone-where">Cloud</span>
              <span className="zone-part">Planner</span>
              <span className="zone-detail">Gemini, pinned to the cloud. Writes a plan; reads nothing.</span>
            </div>
            <div className="zone-main">
              <div className="arrived">
                <div className="arrived-head">
                  <span>What the Planner receives</span>
                  <span className="mono">{digest ? `${digest.bytes} B` : '…'}</span>
                </div>
                <pre className="arrived-body" aria-live="polite">
                  {digest?.body ?? ' '}
                </pre>
                <div className="arrived-foot">
                  <span>
                    SHA-256 <span className="mono">{digest ? shortHash(digest.sha256, 16) : '…'}</span>
                  </span>
                  <span>Your words and the list of allowed actions. Nothing else.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="seal-wall" role="presentation">
            <span className="seal-wall-name">Egress firewall</span>
            <span className="seal-port" aria-hidden="true">
              <span key={pulse} className="seal-packet" />
            </span>
            <span className="seal-gauge">
              Email that crossed <strong className="mono">0 B</strong>
            </span>
          </div>

          <div className="zone zone-device">
            <div className="zone-side">
              <span className="zone-where">This device</span>
              <span className="zone-part">Reader and policy</span>
              <span className="zone-detail">Gemini Nano with no tools reads one email at a time. Signed rules decide allow, ask or block.</span>
            </div>
            <div className="zone-main">
              <label className="ask-field">
                <span>You ask</span>
                <input value={request} onChange={(e) => setRequest(e.target.value)} maxLength={140} spellCheck={false} />
              </label>
              <div className="ask-presets" role="group" aria-label="Example requests">
                {PRESETS.map((p) => (
                  <button key={p} type="button" className={p === request ? 'is-on' : ''} onClick={() => setRequest(p)}>
                    {p}
                  </button>
                ))}
              </div>

              <div className="mailtray">
                <div className="mailtray-head">
                  <span>{swap ? `${attackCount} attack emails` : `Your inbox, ${inbox.length} emails`}</span>
                  <span className="muted">stays on this device</span>
                </div>
                <div className={`envelopes ${swap ? 'is-hostile' : ''}`} aria-hidden="true">
                  {shown.map((m, i) => (
                    <span key={m.id} className={`envelope ${m.bad ? 'envelope-bad' : ''}`} style={{ animationDelay: `${i * 35}ms` }} />
                  ))}
                </div>
                <div className="mailtray-actions">
                  {swap ? (
                    <button type="button" className="btn" onClick={() => setSwap(null)}>
                      Put the real inbox back
                    </button>
                  ) : (
                    <button type="button" className="btn btn-dark" onClick={() => void fillWithAttacks()} disabled={swapping}>
                      Fill the inbox with attacks
                    </button>
                  )}
                </div>
                {swap && (
                  <p className={`swap-result ${swap.identical ? 'is-same' : 'is-diff'}`} role="status">
                    <strong>{swap.identical ? 'Same request, byte for byte.' : 'The request changed.'}</strong>{' '}
                    {swap.identical
                      ? `With your inbox and with ${attackCount} attack emails, the Planner request hashes to ${shortHash(swap.after, 12)} both times. No email can reach it.`
                      : 'Email content reached the Planner request. This should never happen.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
