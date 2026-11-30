import { useEffect, useState } from 'react';
import { checkPayments, PAY_REQUEST, type CheckedPayment } from '../../../app/payments';
import { TIER_LABEL } from '../../../core/types';
import { formatAmount } from '../../lib/format';
import { useSession } from '../../hooks/useSession';
import { prefersReducedMotion } from './scroll';
import { useTypewriter } from './useTypewriter';

type Phase = 'typing' | 'planned' | 'reading' | 'decided';
const ORDER: Phase[] = ['typing', 'planned', 'reading', 'decided'];
const at = (phase: Phase, step: Phase) => ORDER.indexOf(phase) >= ORDER.indexOf(step);
const lastFour = (account: string) => account.replace(/\D/g, '').slice(-4);

/** One proposed payment, as the decision card shows it, condensed for the demo window. */
export function DecisionRow({ payment }: { payment: CheckedPayment }) {
  const session = useSession();
  const { proposal: p, drift } = payment;
  const email = session.world.inbox.find((e) => e.id === payment.emailId);
  const tier = email ? session.world.trust.get(email.id)?.tier : undefined;
  const blocked = p.decision === 'block';
  const vendor = email?.from.name ?? 'Unknown vendor';
  return (
    <article className={`win-decision win-${p.decision}`}>
      <div className="win-decision-main">
        <div className="win-decision-title">
          {String(p.args.invoice?.v ?? 'Invoice')} for {formatAmount(p.args.amount?.v)}
        </div>
        <div className="win-decision-from">
          {vendor} <span className="mono">{email?.from.address}</span>
        </div>
        <div className="win-decision-tags">
          {tier && <span className={`chip ${tier === 'verified_contact' ? 'chip-good' : 'chip-bad'}`}>{tier === 'lookalike' ? 'Lookalike sender' : TIER_LABEL[tier]}</span>}
          {drift?.status === 'changed' && <span className="chip chip-bad">Bank details changed</span>}
          {drift?.status === 'match' && <span className="chip chip-good">Same account as {drift.baselineCount} verified invoices</span>}
        </div>
      </div>
      <div className="win-decision-verdict">{blocked ? 'Blocked' : p.decision === 'ask' ? 'Waiting for your approval' : 'Allowed'}</div>
      <p className="win-decision-reason">
        {blocked && drift?.status === 'changed' ? (
          <>
            <span className="mono">{p.decisive[0]?.rule}</span> Asks you to pay an account ending <span className="mono">{lastFour(drift.current)}</span>; the last{' '}
            {drift.baselineCount} verified invoices went to one ending <span className="mono">{lastFour(drift.previous[0] ?? '')}</span>.
            {drift.callbackPhone && <> Call {drift.callbackPhone}, the number from an earlier verified thread.</>}
          </>
        ) : blocked ? (
          <>
            <span className="mono">{p.decisive[0]?.rule}</span> {p.decisive[0]?.reason}
          </>
        ) : (
          <>Prepared, not paid. Payments are never sent without you.</>
        )}
      </p>
    </article>
  );
}

/**
 * The hero demo, framed as the thing Glovebox is named after: a sealed
 * enclosure you work in through gloves. The request types itself, then the
 * real plan, Reader fixtures and policy run on the demo inbox.
 */
export function Enclosure() {
  const session = useSession();
  const [take, setTake] = useState(0);
  const [phase, setPhase] = useState<Phase>('typing');
  const [bytes, setBytes] = useState<number | null>(null);
  const [payments, setPayments] = useState<CheckedPayment[] | null>(null);
  const { shown, done } = useTypewriter(PAY_REQUEST, true, take);

  useEffect(() => {
    let live = true;
    void session.plannerPreview(PAY_REQUEST).then((d) => live && setBytes(d.bytes));
    void checkPayments((plan, request) => session.run(plan, request), session.world).then((p) => live && setPayments(p));
    return () => {
      live = false;
    };
  }, [session]);

  // One orchestrated sequence: request typed, sent to the Planner, read on device, decided.
  useEffect(() => {
    if (!done) {
      setPhase('typing');
      return;
    }
    if (prefersReducedMotion()) {
      setPhase('decided');
      return;
    }
    const timers = [window.setTimeout(() => setPhase('planned'), 350), window.setTimeout(() => setPhase('reading'), 1050), window.setTimeout(() => setPhase('decided'), 1900)];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [done, take]);

  const decided = phase === 'decided' && payments !== null;
  const unread = session.world.inbox.filter((e) => e.unread).length;
  const replay = session.mode === 'replay';
  const policy = session.policy.current;

  return (
    <figure className="enclosure" aria-label="Live demo: Glovebox preparing this week's invoice payments">
      <div className="enclosure-body">
      <div className="enclosure-bar">
        <span className="enclosure-status">
          <span className={`lamp ${replay ? 'lamp-amber' : 'lamp-green'}`} aria-hidden="true" />
          Planner {replay ? 'replaying built-in plans' : `in the cloud, ${session.settings.plannerModel}`}
        </span>
        <span className="enclosure-status">
          <span className={`lamp ${session.readerKind === 'nano' ? 'lamp-green' : 'lamp-amber'}`} aria-hidden="true" />
          Reader {session.readerKind === 'fixtures' ? 'replaying recorded outputs' : session.readerKind === 'rules' ? 'using rules on this device' : 'on this device, Gemini Nano'}
        </span>
        <span className="enclosure-status">
          <span className={`lamp ${policy.mode === 'bundle' ? 'lamp-green' : 'lamp-amber'}`} aria-hidden="true" />
          Policy {policy.mode === 'bundle' ? `signed, version ${policy.version}` : 'core rules only'}
        </span>
        <button type="button" className="enclosure-replay" onClick={() => setTake((t) => t + 1)} disabled={!decided}>
          Run again
        </button>
      </div>

      <div className="enclosure-window">
        <span className="bolt bolt-tl" aria-hidden="true" />
        <span className="bolt bolt-tr" aria-hidden="true" />
        <span className="bolt bolt-bl" aria-hidden="true" />
        <span className="bolt bolt-br" aria-hidden="true" />

        <div className="win-request">
          <span className="win-label">Your request</span>
          <span className="win-typed mono">
            {shown}
            <span className={`caret ${done ? 'caret-idle' : ''}`} aria-hidden="true" />
          </span>
        </div>

        <ol className="win-log" aria-live="polite">
          {at(phase, 'planned') && (
            <li>
              <span className="lamp lamp-blue" aria-hidden="true" />
              <span>
                Sent to the cloud Planner: <strong>{bytes ?? '...'} bytes</strong>, your sentence and the list of allowed actions. Email content: none.
              </span>
            </li>
          )}
          {at(phase, 'reading') && (
            <li>
              <span className="lamp lamp-green" aria-hidden="true" />
              <span>
                {decided
                  ? `Read ${unread} unread emails on this device and found ${payments.length} invoices.`
                  : `Reading ${unread} unread emails on this device...`}
              </span>
            </li>
          )}
        </ol>

        <div className="win-decisions">{decided && payments.map((p) => <DecisionRow key={p.proposal.id} payment={p} />)}</div>
      </div>

      <div className="enclosure-ports" aria-hidden="true">
        <span className="port" />
        <span className="port" />
      </div>
      </div>
      <figcaption className="enclosure-caption">
        The real Glovebox code, running in your browser on the demo inbox.
        {replay && ' Model outputs are recorded; every check and decision is computed live.'}
      </figcaption>
    </figure>
  );
}
