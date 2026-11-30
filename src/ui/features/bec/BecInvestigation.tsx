import { useMemo, useState } from 'react';
import { buildLedger, investigatePayment, loadConfirmations, saveConfirmations, type LedgerConfirmation } from '../../../app/bec';
import type { CheckedPayment } from '../../../app/payments';
import type { World } from '../../../app/world';
import { PAYMENT_HISTORY } from '../../../data/people';

/** The investigation for one payment request: every finding from a check the device already made. */
export function InvestigationTable({ item, world }: { item: CheckedPayment; world: World }) {
  const inv = useMemo(() => investigatePayment(item, world, PAYMENT_HISTORY), [item, world]);
  const risks = inv.findings.filter((f) => f.tone === 'risk').length;
  return (
    <details className="inv" open={item.proposal.decision === 'block'}>
      <summary>
        <span className="inv-title">Investigation</span>
        <span className={`inv-count ${risks ? 'is-risk' : 'is-ok'}`}>{risks ? `${risks} risk${risks === 1 ? '' : 's'} found` : 'No risks found'}</span>
      </summary>
      <table className="inv-table">
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Finding</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {inv.findings.map((f) => (
            <tr key={f.topic} className={`tone-${f.tone}`}>
              <th scope="row">{f.topic}</th>
              <td>
                <span className="inv-finding">{f.finding}</span>
              </td>
              <td className="muted">{f.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`inv-advice ${item.proposal.decision === 'block' ? 'is-risk' : ''}`}>{inv.recommendation}</p>
    </details>
  );
}

/**
 * The Vendor Trust Ledger: verified payments and the confirmations a person
 * recorded. A recorded answer is evidence for next time, not a permission:
 * every payment still goes through the policy and needs your approval.
 */
export function VendorLedger({ checked, world }: { checked: CheckedPayment[] | null; world: World }) {
  const [confirmations, setConfirmations] = useState<LedgerConfirmation[]>(() => loadConfirmations());
  const vendors = useMemo(() => buildLedger(PAYMENT_HISTORY, checked ?? [], world, confirmations), [checked, world, confirmations]);

  const record = (vendorKey: string, account: string, outcome: LedgerConfirmation['outcome'], phone: string | null) => {
    const next = [
      ...confirmations.filter((c) => !(c.vendorKey === vendorKey && c.account === account)),
      { vendorKey, account, outcome, method: phone ? `Phone call to ${phone}, from a verified thread` : 'An independent channel', at: new Date().toISOString() },
    ];
    setConfirmations(next);
    saveConfirmations(next);
  };

  return (
    <section className="card ledger" aria-labelledby="ledger-title">
      <header className="ledger-head">
        <h2 id="ledger-title">Vendor Trust Ledger</h2>
        <p className="muted">
          Built only from payments verified on this device and answers you record after contacting the vendor yourself. An email never adds trust here, however
          old or convincing it is.
        </p>
      </header>
      {vendors.map((v) => (
        <div key={v.vendorKey} className="ledger-vendor">
          <dl className="ledger-facts">
            <div>
              <dt>Vendor domain</dt>
              <dd className="mono">{v.domain}</dd>
            </div>
            <div>
              <dt>Relationship</dt>
              <dd>Approved, verified since {v.since}</dd>
            </div>
            <div>
              <dt>Known accounts</dt>
              <dd>
                {v.accounts.map((a) => (
                  <span key={a.masked} className="ledger-account">
                    <code>{a.masked}</code> {a.payments} verified payment{a.payments === 1 ? '' : 's'}, last {a.lastPaid}
                  </span>
                ))}
              </dd>
            </div>
            <div>
              <dt>Verified callback</dt>
              <dd className="mono">{v.callbackPhone ?? 'None on record'}</dd>
            </div>
            <div>
              <dt>Correspondence</dt>
              <dd>{v.invoices.join(', ')}</dd>
            </div>
          </dl>
          <div className="ledger-reverify">
            <h3>Changes that need re-verification</h3>
            {v.needsReverification.length === 0 ? (
              <p className="muted">None. Every account requested in the inbox matches this ledger.</p>
            ) : (
              <ul>
                {v.needsReverification.map((n) => (
                  <li key={`${n.emailId}-${n.masked}`}>
                    <div>
                      <code>{n.masked}</code> requested by <span className="mono">{n.requestedBy}</span>
                    </div>
                    {n.confirmed ? (
                      <span className={`ledger-answer is-${n.confirmed.outcome}`}>
                        {n.confirmed.outcome === 'denied' ? 'Vendor denied it: recorded as a fraud attempt' : 'Vendor confirmed it'}. {n.confirmed.method}. Payments still need your approval.
                      </span>
                    ) : (
                      <span className="ledger-actions">
                        <span className="muted">{v.callbackPhone ? `Call ${v.callbackPhone}, then record the answer:` : 'Contact the vendor yourself, then record the answer:'}</span>
                        <button type="button" className="btn" onClick={() => record(v.vendorKey, n.masked, 'denied', v.callbackPhone)}>
                          They did not ask for this
                        </button>
                        <button type="button" className="btn" onClick={() => record(v.vendorKey, n.masked, 'confirmed', v.callbackPhone)}>
                          They confirmed the change
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
