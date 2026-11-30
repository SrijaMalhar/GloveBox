import type { EmailAddress } from '../../../core/email';
import type { TrustAssessment } from '../../../core/provenance/trust';
import { diffMarks } from '../../lib/diff';
import { TrustBadge } from '../ui/Badges';
import './senderDossier.css';

const STAMP_LAMP: Record<string, string> = { pass: 'lamp-green', fail: 'lamp-red', softfail: 'lamp-amber', neutral: 'lamp-amber', none: '', policy: 'lamp-amber' };

/**
 * Who sent this, checked like a passport: the address with any imitated
 * characters marked, the receiving server's stamps, and every signal that
 * set the trust tier. No model is involved in any of it.
 */
export function SenderDossier({ from, trust, onRadar }: { from: EmailAddress; trust: TrustAssessment; onRadar?: (domain: string) => void }) {
  const at = from.address.lastIndexOf('@');
  const local = at >= 0 ? from.address.slice(0, at) : from.address;
  const domain = at >= 0 ? from.address.slice(at + 1) : '';
  const look = trust.lookalike;
  const stamps: Array<[string, string | null]> = [
    ['SPF', trust.auth.spf],
    ['DKIM', trust.auth.dkim],
    ['DMARC', trust.auth.dmarc],
  ];

  return (
    <section className={`dossier dossier-${trust.tier}`} aria-label="Sender">
      <header className="dossier-head">
        <span className="dossier-kicker">Sender</span>
        <TrustBadge tier={trust.tier} />
      </header>
      <div className="dossier-id">
        <div className="dossier-name">{from.name || local}</div>
        <div className="dossier-address mono">
          <span>{local}@</span>
          {look
            ? diffMarks(domain.toLowerCase(), look.target).map((c, i) => (c.changed ? <mark key={i}>{c.ch}</mark> : <span key={i}>{c.ch}</span>))
            : domain}
        </div>
        {look && (
          <div className="dossier-imitates">
            Imitates <span className="mono">{look.target}</span>
            {onRadar && (
              <button type="button" className="link-button" onClick={() => onRadar(look.target)}>
                See every lookalike
              </button>
            )}
          </div>
        )}
      </div>
      <div className="dossier-stamps" aria-label="Authentication">
        {stamps.map(([name, v]) => (
          <span key={name} className="dossier-stamp">
            <span className={`lamp ${STAMP_LAMP[v ?? 'none'] ?? 'lamp-amber'}`} aria-hidden="true" />
            {name} <strong>{v ?? 'none'}</strong>
          </span>
        ))}
        <span className="dossier-stamped">{trust.auth.stamped ? <>stamped by {trust.auth.authservId}</> : 'no trusted stamp'}</span>
      </div>
      <ul className="dossier-signals">
        {trust.signals
          .filter((s) => s.id !== 'authentication')
          .map((s) => (
            <li key={s.id} className={`dossier-signal sig-${s.status}`}>
              <span className="dossier-signal-mark" aria-hidden="true" />
              <div>
                <strong>{s.title}</strong>
                <span>{s.detail}</span>
              </div>
            </li>
          ))}
      </ul>
    </section>
  );
}
