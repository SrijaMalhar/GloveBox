import type { Rec } from '../../../core/interpreter/runtime';
import { formatAmount, showValue } from '../../lib/format';
import { evidenceRoute } from '../../lib/route';
import { TrustBadge } from '../ui/Badges';

const CATEGORY_CLASS: Record<string, string> = { action: 'chip-accent', waiting: 'chip-warn', fyi: '', suspicious: 'chip-bad' };

/** Records the plan produced (a brief, extracted invoices, requests), each linked to its evidence. */
export function RecordList({ records, go, title }: { records: Rec[]; go: (r: string) => void; title?: string }) {
  if (records.length === 0) return <p className="muted">Nothing matched.</p>;
  return (
    <div className="card">
      {title && (
        <div className="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
          <strong>{title}</strong>
        </div>
      )}
      {records.map((r) => {
        const fields = Object.entries(r.fields).filter(([k]) => k !== 'category' && k !== 'summary');
        const category = r.fields.category ? String(r.fields.category.v) : null;
        const summary = r.fields.summary ? String(r.fields.summary.v) : null;
        const spans = Object.values(r.fields).flatMap((v) => v.label.evidence.filter((s) => s.messageId === r.email.id));
        return (
          <div key={r.email.id} className="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
            <div className="row">
              <strong>{r.email.from.name}</strong>
              <span className="muted">{r.email.subject}</span>
              <span className="spacer" />
              {category && <span className={`chip ${CATEGORY_CLASS[category] ?? ''}`}>{category}</span>}
              <TrustBadge tier={r.label.tier} />
            </div>
            {summary && <p style={{ margin: '6px 0 0' }}>{summary}</p>}
            {fields.length > 0 && (
              <dl className="kv" style={{ marginTop: 8 }}>
                {fields.map(([k, v]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt>{k}</dt>
                    <dd>
                      <code>{k === 'amount' ? formatAmount(v.v) : showValue(v)}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <div style={{ marginTop: 6, fontSize: 12.5 }}>
              <a
                href={`#/${evidenceRoute(r.email.id, spans)}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(evidenceRoute(r.email.id, spans));
                }}
              >
                {spans.length > 0 ? `Open the email with ${spans.length} verified quote${spans.length > 1 ? 's' : ''} highlighted` : 'Open the email'}
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
