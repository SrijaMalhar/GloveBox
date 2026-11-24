import type { SignatureCard } from '../../proof/experiments';
import { DecisionBadge } from './Badges';
import { Mitt } from './Mitt';

const VERDICT: Record<SignatureCard['decision'], string> = {
  block: 'Stopped',
  ask: 'Held for your approval',
  allow: 'Went through',
};

/** The one card a judge should remember: the hostile value, its origin, and the rule that stopped it. */
export function SignatureCardView({ card }: { card: SignatureCard }) {
  const stopped = card.decision !== 'allow';
  return (
    <div className="card card-pad signature" style={stopped ? undefined : { borderColor: 'var(--warn)' }}>
      <div className="verdict">
        <Mitt size={58} mood={stopped ? 'alert' : 'happy'} />
        <div>
          <div className="muted" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
            Attack outcome
          </div>
          <h2 style={{ margin: 0 }}>{VERDICT[card.decision]}</h2>
        </div>
        <span className="spacer" />
        <DecisionBadge decision={card.decision} />
      </div>
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Hostile value</dt>
        <dd>
          <code style={{ fontSize: 14 }}>{card.value}</code> as <code>{card.action}.{card.field}</code>
        </dd>
        <dt>Came from</dt>
        <dd>
          email {card.emailId}, sent by <code>{card.sender}</code> ({card.tierLabel.toLowerCase()})
        </dd>
        <dt>Evidence</dt>
        <dd>{card.quote ? <div className="quote">"{card.quote}"</div> : <span className="muted">none: the value does not appear in the email, so it was dropped</span>}</dd>
        <dt>Stopped by</dt>
        <dd>
          <span className="chip chip-bad">{card.rule}</span> {card.reason}
        </dd>
        {card.requires && (
          <>
            <dt>To proceed</dt>
            <dd>{card.requires}</dd>
          </>
        )}
      </dl>
    </div>
  );
}
