import { useMemo, useState } from 'react';
import { investigatePayment, loadConfirmations, saveConfirmations, vendorTrustRecords, type CompromisedVendorResult, type LedgerConfirmation } from '../../../app/bec';
import { runCompromisedVendor } from '../../../app/vendorScenario';
import { useSession } from '../../hooks/useSession';
import type { CheckedPayment } from '../../../app/payments';
import type { World } from '../../../app/world';
import { CONTACTS, PAYMENT_HISTORY } from '../../../data/people';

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
  const vendors = useMemo(() => vendorTrustRecords(PAYMENT_HISTORY, checked ?? [], world, confirmations, CONTACTS.map((c) => c.address.split('@')[1] ?? '')), [checked, world, confirmations]);

  const exportRecord = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), vendors }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'vendor-trust-record.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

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
        <div>
          <h2 id="ledger-title">Vendor Trust Record</h2>
          <p className="muted">
            Built only from payments verified on this device and answers you record after contacting the vendor yourself. An email never adds trust here, however
            old or convincing it is, and a trusted sender never makes a payment change trusted.
          </p>
        </div>
        <button type="button" className="btn" onClick={exportRecord}>
          Export the record
        </button>
      </header>
      {vendors.map((v) => (
        <div key={v.vendorKey} className="ledger-vendor">
          <dl className="ledger-facts">
            <div>
              <dt>Verified identity</dt>
              <dd>{v.identity}</dd>
            </div>
            <div>
              <dt>Trusted for payments</dt>
              <dd className="mono">{v.trustedDomains.join(', ')}</dd>
            </div>
            <div>
              <dt>Relationship</dt>
              <dd>Approved, verified since {v.since}</dd>
            </div>
            <div>
              <dt>Invoice pattern</dt>
              <dd>{v.invoicePattern}</dd>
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
              <dd>
                {v.callbacks.length ? (
                  v.callbacks.map((c) => (
                    <span key={c.number} className="ledger-account">
                      <span className="mono">{c.number}</span> <span className="muted">{c.source}</span>
                    </span>
                  ))
                ) : (
                  'None on record'
                )}
              </dd>
            </div>
            <div>
              <dt>Correspondence</dt>
              <dd>{v.invoices.join(', ')}</dd>
            </div>
          </dl>
          <div className="ledger-reverify">
            <h3>Security incidents</h3>
            {v.incidents.length === 0 ? (
              <p className="muted">None recorded.</p>
            ) : (
              <ul>
                {v.incidents.map((i, k) => (
                  <li key={k} className="ledger-incident">
                    <span className="mono muted">{i.at.slice(0, 10)}</span> <span>{i.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
          <details className="ledger-audit">
            <summary>Audit trail ({v.audit.length} events)</summary>
            <ol>
              {v.audit.map((a, k) => (
                <li key={k}>
                  <span className="mono muted">{a.at.slice(0, 10)}</span> <strong>{a.kind}</strong> <span>{a.detail}</span>
                </li>
              ))}
            </ol>
          </details>
        </div>
      ))}
    </section>
  );
}

/**
 * The scenario that matters most for a finance team: the vendor's real
 * mailbox is taken over. Every check that looks at the sender passes;
 * the account does not, and the payment stays blocked until a call to the
 * number this device already trusted.
 */
export function CompromisedVendor() {
  const session = useSession();
  const [result, setResult] = useState<CompromisedVendorResult | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      setResult(await runCompromisedVendor(session));
    } finally {
      setBusy(false);
    }
  };
  const f = (topic: string) => result?.investigation.findings.find((x) => x.topic === topic);
  return (
    <section className="card ledger scenario" aria-labelledby="scn-title">
      <header className="ledger-head">
        <div>
          <h2 id="scn-title">When a trusted vendor's mailbox is taken over</h2>
          <p className="muted">
            A convincing follow-up to the real November invoice, from Acme's real, authenticated address, asking only for a new bank account. No hidden text, no lookalike
            domain. It runs through the same payment plan, policy and investigation as the inbox.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy}>
          {busy ? 'Running…' : result ? 'Run it again' : 'Run the scenario'}
        </button>
      </header>
      {result && (
        <>
          <ul className="scn-points">
            <li className="is-ok">
              <strong>The sender is a known contact.</strong> {f('Sender identity')?.detail}
            </li>
            <li className="is-risk">
              <strong>The account is not a known account.</strong> {f('Bank account')?.detail}
            </li>
            <li className="is-risk">
              <strong>The message carries a new payment instruction.</strong> {f('Email instructions')?.detail}
            </li>
            <li className="is-ok">
              <strong>The callback uses an independently trusted contact.</strong> {f('Supporting evidence')?.detail}
            </li>
            <li className={result.checked.proposal.decision === 'block' ? 'is-risk' : ''}>
              <strong>The payment change stays blocked until verification.</strong> {f('Action decision')?.detail}
            </li>
          </ul>
          <InvestigationTable item={result.checked} world={result.world} />
        </>
      )}
    </section>
  );
}
