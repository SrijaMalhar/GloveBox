import type { Proposal } from '../../../core/interpreter/runtime';
import { TIER_LABEL, type Value } from '../../../core/types';
import { formatAmount, showValue } from '../../lib/format';
import { evidenceRoute } from '../../lib/route';
import { useSession } from '../../hooks/useSession';
import { DecisionBadge, TrustBadge } from '../ui/Badges';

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

function origin(v: Value): string {
  if (v.label.origins.includes('proof')) return 'hostile test input';
  if (v.label.tier === 'user' && v.label.sources.length > 0) return 'approved by you';
  if (v.label.sources.length === 0) return v.label.origins.includes('user') ? 'typed by you' : 'written by the Planner';
  return `read from ${v.label.senders.join(', ') || 'an email'}`;
}

function ArgRow({ name, v, go }: { name: string; v: Value; go: (r: string) => void }) {
  const session = useSession();
  const spans = v.label.evidence;
  // Message arguments carry an email id; show which email it is.
  const email = typeof v.v === 'string' ? session.world.inbox.find((e) => e.id === v.v) : undefined;
  const raw = email ? `"${email.subject}" from ${email.from.address}` : showValue(v);
  return (
    <>
      <dt>{name}</dt>
      <dd>
        <div className="row" style={{ gap: 6 }}>
          <code>{name === 'amount' ? formatAmount(v.v) : raw.length > 160 ? `${raw.slice(0, 160)}…` : raw}</code>
          {v.label.sources.length === 0 && !v.label.origins.includes('user') ? <span className="chip chip-accent">Planner</span> : <TrustBadge tier={v.label.tier} />}
          {v.label.confidence === 'low' && <span className="chip chip-warn">Reader models disagreed</span>}
        </div>
        <div className="muted" style={{ fontSize: 12.5 }}>
          {origin(v)}
          {email && spans.length === 0 && (
            <>
              {', '}
              <a
                href={`#/inbox/${email.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(`inbox/${email.id}`);
                }}
              >
                open email
              </a>
            </>
          )}
          {spans.length > 0 && (
            <>
              {', '}
              <a
                href={`#/${evidenceRoute(spans[0]!.messageId, spans.filter((s) => s.messageId === spans[0]!.messageId))}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(evidenceRoute(spans[0]!.messageId, spans.filter((s) => s.messageId === spans[0]!.messageId)));
                }}
              >
                show evidence
              </a>
            </>
          )}
        </div>
      </dd>
    </>
  );
}

/**
 * One proposed action: what it would do, where each argument came from, and
 * which rule decided it. Nothing here executes; approving is the user's call.
 */
export function ProposalCard({ proposal, go, onApprove }: { proposal: Proposal; go: (r: string) => void; onApprove?: (p: Proposal) => void }) {
  const { decision, decisive, results } = proposal;
  const fired = results.filter((r) => r.decision !== 'allow');
  return (
    <div className={`card card-pad decision decision-${decision}`}>
      <div className="row" style={{ marginBottom: 10 }}>
        <strong style={{ fontSize: 15 }}>{ACTION_TITLE[proposal.action] ?? proposal.action}</strong>
        <span className="spacer" />
        <DecisionBadge decision={decision} />
      </div>
      <dl className="kv">
        {Object.entries(proposal.args).map(([k, v]) => (
          <ArgRow key={k} name={k} v={v} go={go} />
        ))}
      </dl>
      {decisive.length > 0 && decision !== 'allow' && (
        <div style={{ marginTop: 10 }}>
          {(fired.length > 0 ? fired : decisive).map((r, i) => (
            <div key={`${r.rule}-${i}`} className="rule">
              <span className={`chip ${r.decision === 'block' ? 'chip-bad' : 'chip-warn'}`}>{r.rule}</span>
              <div>
                <div style={{ fontWeight: 600 }}>{r.title}</div>
                <div className="muted">{r.reason}</div>
                {r.requires && <div style={{ marginTop: 4 }}>To proceed: {r.requires}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      {decision === 'allow' && (
        <div className="rule">
          <span className="chip chip-good">OK</span>
          <div className="muted">Every rule passed. The weakest input here is {TIER_LABEL[minTierOf(proposal)].toLowerCase()}.</div>
        </div>
      )}
      {decision === 'ask' && onApprove && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" onClick={() => onApprove(proposal)}>
            Approve this action
          </button>
          <span className="muted">Approving records your decision. In this demo nothing is actually sent.</span>
        </div>
      )}
    </div>
  );
}

function minTierOf(p: Proposal) {
  const order = ['lookalike', 'unauthenticated', 'authenticated_stranger', 'verified_contact', 'user'] as const;
  const tiers = Object.values(p.args).map((v) => v.label.tier);
  return order.find((t) => tiers.includes(t)) ?? 'user';
}
