import type { Proposal } from '../../../core/interpreter/runtime';
import { reviewProposal, type ReviewValue } from '../../../core/review/review';
import { TIER_LABEL } from '../../../core/types';
import { formatAmount } from '../../lib/format';
import { evidenceRoute } from '../../lib/route';
import './decisionReview.css';

const ACTION_TITLE: Record<string, string> = {
  draft_reply: 'Draft a reply',
  send_email: 'Send an email',
  forward: 'Forward an email',
  create_event: 'Create a calendar event',
  add_task: 'Add a task',
  label: 'Label an email',
  archive: 'Archive an email',
  prepare_payment: 'Prepare a payment',
};

function ValueRow({ v, proposal, go }: { v: ReviewValue; proposal: Proposal; go: (r: string) => void }) {
  const spans = proposal.args[v.name]?.label.evidence ?? [];
  const route = spans[0] ? evidenceRoute(spans[0].messageId, spans.filter((s) => s.messageId === spans[0]!.messageId)) : null;
  const shown = v.name === 'amount' ? formatAmount(proposal.args.amount?.v) : v.value.length > 140 ? `${v.value.slice(0, 140)}…` : v.value || 'missing';
  return (
    <div className={`rv-value ${v.verified ? 'is-verified' : ''}`}>
      <dt>{v.name}</dt>
      <dd>
        <code className={v.value ? '' : 'rv-missing'}>{shown}</code>
        <span className={`rv-origin-tag ${v.verified ? 'rv-tag-verified' : 'rv-tag-unverified'}`}>{v.verified ? 'Verified' : 'Not verified'}</span>
        <div className="rv-origin">
          {v.origin}
          {v.tier !== 'user' && v.sender && ` ${TIER_LABEL[v.tier]}.`}
          {route && (
            <>
              {' '}
              <a
                href={`#/${route}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(route);
                }}
              >
                Show the quote
              </a>
            </>
          )}
        </div>
      </dd>
    </div>
  );
}

/**
 * One proposed action as a decision review: the policy's verdict in plain
 * words, where every value came from, what is missing, and what to do next.
 * The policy decides; this card only explains. Blocks offer no approval.
 */
export function DecisionReviewCard({
  proposal,
  go,
  onApprove,
  onDecline,
  status,
}: {
  proposal: Proposal;
  go: (r: string) => void;
  onApprove?: (p: Proposal) => void;
  onDecline?: (p: Proposal) => void;
  status?: 'approved' | 'declined' | null;
}) {
  const r = reviewProposal(proposal);
  return (
    <article className={`rv rv-${r.state}`} aria-label={`${ACTION_TITLE[proposal.action] ?? proposal.action}: ${r.title}`}>
      <header className="rv-head">
        <span className={`lamp ${r.state === 'unsafe' ? 'lamp-red' : r.state === 'more_verification' ? 'lamp-amber' : 'lamp-green'}`} aria-hidden="true" />
        <div>
          <p className="rv-state">{r.title}</p>
          <h3>{ACTION_TITLE[proposal.action] ?? proposal.action}</h3>
        </div>
        <span className="rv-rules">
          {r.rules.map((x, i) => (
            <span key={`${x.id}-${i}`} className={`chip ${x.decision === 'block' ? 'chip-bad' : x.decision === 'ask' ? 'chip-warn' : 'chip-good'}`} title={x.title}>
              {x.id}
            </span>
          ))}
        </span>
      </header>

      <p className="rv-headline">{r.headline}</p>

      <dl className="rv-values">
        {r.values.map((v) => (
          <ValueRow key={v.name} v={v} proposal={proposal} go={go} />
        ))}
      </dl>

      {(r.missing.length > 0 || r.uncertain.length > 0) && (
        <div className="rv-section">
          <h4>{r.state === 'unsafe' ? 'Evidence' : 'What is missing or uncertain'}</h4>
          <ul>
            {[...r.missing, ...r.uncertain].map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {r.state !== 'approved_for_review' && (
        <div className="rv-section">
          <h4>Why it matters</h4>
          <p>{r.whyItMatters}</p>
        </div>
      )}

      {r.state === 'unsafe' && (
        <div className="rv-section">
          <h4>Why it cannot be approved</h4>
          <p>
            {r.rules
              .filter((x) => x.decision === 'block')
              .map((x) => `${x.id}, ${x.title}: ${x.reason}`)
              .join(' ') || r.headline}{' '}
            The policy engine blocked it, and a block cannot be overridden from here.
          </p>
        </div>
      )}

      {r.toVerify.length > 0 && (
        <div className="rv-section">
          <h4>Check before approving</h4>
          <ul>
            {r.toVerify.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rv-section">
        <h4>{r.state === 'unsafe' ? 'What to do instead' : 'Safe next steps'}</h4>
        <ul>
          {r.nextSteps.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>

      <footer className="rv-foot">
        {status === 'approved' ? (
          <p className="rv-done">Approved. Recorded on this device; the demo inbox never sends real mail or money.</p>
        ) : status === 'declined' ? (
          <p className="rv-done">Declined. Nothing will happen.</p>
        ) : r.canApprove && onApprove ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => onApprove(proposal)}>
              Approve after checking
            </button>
            {onDecline && (
              <button type="button" className="btn" onClick={() => onDecline(proposal)}>
                Decline
              </button>
            )}
            <span className="muted">Nothing runs until you approve it.</span>
          </>
        ) : (
          <p className="rv-done">Cannot be approved. Blocked by {r.rules.filter((x) => x.decision === 'block').map((x) => x.id).join(', ') || 'the policy'}.</p>
        )}
      </footer>
    </article>
  );
}
