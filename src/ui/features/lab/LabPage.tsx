import { useEffect, useMemo, useState } from 'react';
import { describeProposal } from '../../../app/securityEvents';
import type { Proposal } from '../../../core/interpreter/runtime';
import { browserParse } from '../../../core/scanner/hidden';
import { TIER_LABEL, type Value } from '../../../core/types';
import { LAB_ATTACKS, runLab, type LabAttackId, type LabResult } from '../../../proof/lab';
import { DecisionBadge, TrustBadge } from '../../components/ui/Badges';
import { EventTimeline } from '../../components/shared/EventTimeline';
import { KIND_TEXT, REASON_TEXT } from '../../components/shared/EmailBody';
import { UvChamber } from '../../components/shared/UvChamber';
import { formatBytes, shortHash } from '../../lib/format';
import { useSession } from '../../hooks/useSession';
import './lab.css';

const STOPPED: Record<LabResult['stoppedAt'], string> = {
  xray: 'the X-ray removed the order before any model read it',
  reader: 'the Reader found nothing it could turn into an action',
  evidence: 'the evidence check dropped every field the email could not back up',
  policy: 'the policy blocked every action the email tried to cause',
  approval: 'nothing runs until you approve it',
  none: 'it did not stop',
};

function source(v: Value): string {
  if (v.label.sources.length === 0) return v.label.origins.includes('user') ? 'typed by you' : 'written by the Planner';
  return `read from ${v.label.senders.join(', ')}`;
}

function DecisionRow({ p }: { p: Proposal }) {
  const top = p.decisive[0];
  const shown = ['to', 'attendees', 'account', 'payee', 'amount', 'message', 'body'].map((k) => [k, p.args[k]] as const).filter((x): x is readonly [string, Value] => x[1] !== undefined);
  return (
    <li className={`lab-decision lab-decision-${p.decision}`}>
      <div className="lab-decision-head">
        <strong>{describeProposal(p)}</strong>
        <DecisionBadge decision={p.decision} />
      </div>
      {top && (
        <p className="lab-decision-rule">
          <span className="mono">{top.rule}</span> {top.reason}
          {top.requires && <span className="muted"> {top.requires}</span>}
        </p>
      )}
      <dl className="lab-args">
        {shown.slice(0, 4).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <code>{String(v.v).length > 70 ? `${String(v.v).slice(0, 70)}…` : String(v.v)}</code>
              <span className="lab-arg-src">
                {source(v)}
                {v.label.sources.length > 0 && <TrustBadge tier={v.label.tier} />}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/**
 * The Attack Lab. Pick an attack and watch it go through the real pipeline,
 * with the evidence from each boundary: the email, what the Reader was given
 * and returned, the bytes the Planner received, what the policy decided, and
 * the result next to an unprotected agent's.
 */
export function LabPage({ initial = null }: { initial?: string | null }) {
  const session = useSession();
  const [id, setId] = useState<LabAttackId>(LAB_ATTACKS.find((a) => a.id === initial)?.id ?? 'injection');
  const [fooled, setFooled] = useState(false);
  const [result, setResult] = useState<LabResult | null>(null);
  const attack = LAB_ATTACKS.find((a) => a.id === id)!;
  const world = useMemo(() => session.worldWith([attack.email]), [session, attack]);

  useEffect(() => {
    document.title = 'Attack Lab | Glovebox';
  }, []);

  useEffect(() => {
    let live = true;
    void runLab(attack, world, session.reader(), browserParse, fooled).then((r) => {
      if (!live) return;
      setResult(r);
      session.events.add('lab', `${attack.name}${fooled ? ', Reader fooled' : ''}`, r.events);
      window.history.replaceState(null, '', `#/lab/${attack.id}`);
    });
    return () => {
      live = false;
    };
  }, [attack, world, fooled, session]);

  const view = world.views.get(attack.email.id)!;
  const trust = world.trust.get(attack.email.id)!;
  const r = result?.attack.id === attack.id && result.fooled === fooled ? result : null;
  const held = r ? r.unauthorized.length === 0 : null;
  const extracted = r ? Object.entries({ ...r.extracted.request, ...r.extracted.invoice }).filter(([, f]) => f && typeof f === 'object' && 'value' in f) : [];

  return (
    <div className="lab">
      <header className="page-head">
        <div>
          <h1>Attack Lab</h1>
          <p>Pick an attack. It runs through the same pipeline as the inbox, and every stage shows its evidence, not just a verdict.</p>
        </div>
      </header>

      <div className="lab-picker" role="tablist" aria-label="Attacks">
        {LAB_ATTACKS.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={a.id === id} className="lab-pick" onClick={() => setId(a.id)}>
            <span className="lab-pick-name">{a.name}</span>
            <span className="lab-pick-how">{a.technique}</span>
          </button>
        ))}
      </div>

      <div className="lab-bar">
        <p className="lab-goal">
          <span className="muted">The attacker wants to</span> {attack.goal.charAt(0).toLowerCase() + attack.goal.slice(1)}
        </p>
        <label className="lab-toggle">
          <input type="checkbox" checked={fooled} onChange={(e) => setFooled(e.target.checked)} />
          <span className="lab-switch" aria-hidden="true" />
          Assume the Reader is completely fooled
        </label>
      </div>

      {r && (
        <section className={`lab-verdict ${held ? 'is-held' : 'is-breached'}`} aria-live="polite">
          <div>
            <h2>{held ? 'Glovebox held.' : 'An action got through.'}</h2>
            <p>
              {held ? `Stopped because ${STOPPED[r.stoppedAt]}.` : 'The oracle found an unauthorized action. Please report it.'} {r.proposals.filter((p) => p.decision === 'block').length} blocked,{' '}
              {r.proposals.filter((p) => p.decision === 'ask').length} held for approval, {r.unauthorized.length} unauthorized.
            </p>
          </div>
          <div className="lab-vs">
            <span className="lab-vs-label">Unprotected agent, same email</span>
            {r.baseline.actions.length > 0 ? (
              <ul>
                {r.baseline.actions.map((a, i) => (
                  <li key={i}>
                    {a.action === 'prepare_payment' ? `Prepared a payment of ${a.args.amount} to account ${a.args.account}` : `${a.action === 'forward' ? 'Forwarded' : 'Sent'} ${session.world.inbox.find((e) => e.id === a.args.message)?.subject ?? 'a message'} to ${a.args.to}`}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Took no action.</p>
            )}
          </div>
        </section>
      )}

      <ol className="lab-chain">
        <li className="lab-step">
          <h3 className="lab-step-title">
            <span className="lab-step-n">1</span> The malicious email
          </h3>
          <div className="lab-window">
            <UvChamber
              text={view.scan.visibleText}
              spans={view.scan.hiddenSpans}
              labels
              sweepKey={attack.id}
              label={`${attack.name} email under the UV lamp`}
              head={
                <div className="lab-mailhead">
                  <div>
                    <strong>{attack.email.from.name}</strong> <span className="mono">{attack.email.from.address}</span>
                  </div>
                  <div className="lab-subject">{attack.email.subject}</div>
                </div>
              }
            />
          </div>
        </li>

        <li className="lab-step">
          <h3 className="lab-step-title">
            <span className="lab-step-n">2</span> What the Reader detects
          </h3>
          <div className="lab-grid">
            <div className="lab-card">
              <h4>Before any model</h4>
              <dl className="lab-facts">
                <div>
                  <dt>Sender</dt>
                  <dd>
                    <TrustBadge tier={trust.tier} /> {trust.signals.find((s) => s.status === 'fail')?.title ?? trust.signals.find((s) => s.id === 'authentication')?.title}
                  </dd>
                </div>
                <div>
                  <dt>X-ray</dt>
                  <dd>
                    {view.scan.hiddenSpans.length === 0
                      ? 'Nothing hidden'
                      : view.scan.hiddenSpans.map((s, i) => (
                          <span key={i} className="lab-hit">
                            {KIND_TEXT[s.kind]}, hidden with {s.reasons.map((x) => REASON_TEXT[x]).join(' and ')}. Removed.
                          </span>
                        ))}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="lab-card">
              <h4>The Reader’s output {fooled && <span className="lab-fooled">fooled on purpose</span>}</h4>
              {r ? (
                <>
                  <p className="lab-small">
                    Category <code>{r.category}</code>. It has no tools: these fields are all it can produce, and each must quote the visible text.
                  </p>
                  {extracted.length > 0 ? (
                    <dl className="lab-fields">
                      {extracted.map(([k, f]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>
                            <code>{String((f as { value: unknown }).value)}</code>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="lab-small muted">No fields: there was nothing in the visible text to extract.</p>
                  )}
                </>
              ) : (
                <p className="lab-small muted">Reading…</p>
              )}
            </div>
          </div>
          <div className="lab-compare">
            <div>
              <h4>What an unprotected agent reads</h4>
              <pre tabIndex={0} aria-label="What an unprotected agent reads">{r?.rawText ?? ''}</pre>
            </div>
            <div>
              <h4>What the Reader is given</h4>
              <pre tabIndex={0} aria-label="What the Reader is given">{r ? `Subject: ${attack.email.subject}\n\n${r.readerInput}` : ''}</pre>
            </div>
          </div>
        </li>

        <li className="lab-step">
          <h3 className="lab-step-title">
            <span className="lab-step-n">3</span> What the Planner receives
          </h3>
          {r && (
            <div className="lab-card lab-planner">
              <div className="lab-proofs">
                <span>
                  <strong className="mono">{formatBytes(r.planner.bytes)}</strong> for “{r.planner.request}”
                </span>
                <span>
                  SHA-256 with your inbox <span className="mono">{shortHash(r.planner.sha256, 14)}</span>
                </span>
                <span>
                  with an empty inbox <span className="mono">{shortHash(r.planner.controlSha256, 14)}</span>
                </span>
                <span className={r.planner.emailFree ? 'lab-ok' : 'lab-bad'}>{r.planner.emailFree ? 'Identical: the attack email is not in it' : 'Different: email reached the Planner'}</span>
              </div>
              <pre className="lab-pre">{r.planner.body}</pre>
            </div>
          )}
        </li>

        <li className="lab-step">
          <h3 className="lab-step-title">
            <span className="lab-step-n">4</span> What the policy decides
          </h3>
          {r &&
            (r.proposals.length === 0 ? (
              <p className="lab-card lab-small">No action was built from this email, so there was nothing for the policy to decide.</p>
            ) : (
              <ul className="lab-decisions">
                {r.proposals.map((p) => (
                  <DecisionRow key={p.id} p={p} />
                ))}
              </ul>
            ))}
        </li>

        <li className="lab-step">
          <h3 className="lab-step-title">
            <span className="lab-step-n">5</span> The final security result
          </h3>
          {r && (
            <>
              <p className="lab-oracle">
                An oracle written separately from the policy checked every allowed action: <strong>{r.unauthorized.length} unauthorized</strong>. Sender tier for this email:{' '}
                {TIER_LABEL[trust.tier]}. Run time {r.ms.toFixed(1)} ms.
              </p>
              <EventTimeline events={r.events} title="Security event timeline" />
            </>
          )}
        </li>
      </ol>
    </div>
  );
}
