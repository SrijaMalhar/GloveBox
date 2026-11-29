import type { TrustAssessment } from '../../../core/provenance/trust';
import { TrustBadge } from '../ui/Badges';

/** Why Glovebox trusts a sender as much as it does, one signal per line. */
export function TrustPanel({ trust }: { trust: TrustAssessment }) {
  const { auth, lookalike } = trust;
  return (
    <div className="stack">
      <div className="row">
        <strong>Sender trust</strong>
        <span className="spacer" />
        <TrustBadge tier={trust.tier} />
      </div>
      <div className="signals">
        {trust.signals.map((s) => (
          <div key={s.id} className="signal">
            <span className={`signal-dot dot-${s.status}`} />
            <div>
              <div style={{ fontWeight: 600 }}>{s.title}</div>
              <div className="muted">{s.detail}</div>
            </div>
          </div>
        ))}
      </div>
      <dl className="kv">
        <dt>Stamped by</dt>
        <dd>{auth.stamped ? <code>{auth.authservId}</code> : <span className="muted">no trusted Authentication-Results</span>}</dd>
        <dt>SPF / DKIM / DMARC</dt>
        <dd>
          <code>
            {auth.spf ?? 'none'} / {auth.dkim ?? 'none'} / {auth.dmarc ?? 'none'}
          </code>
        </dd>
        {lookalike && (
          <>
            <dt>Imitates</dt>
            <dd>
              <code>{lookalike.target}</code> ({lookalike.kind.replace('_', ' ')}: {lookalike.detail})
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}
