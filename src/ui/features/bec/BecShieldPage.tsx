import { useEffect, useState } from 'react';
import { checkPayments, type CheckedPayment } from '../../../app/payments';
import { maskAccount, type DriftResult } from '../../../core/provenance/bankDrift';
import { PAYMENT_HISTORY } from '../../../data/people';
import { AccountHistory } from './AccountHistory';
import { CompromisedVendor, InvestigationTable, VendorLedger } from './BecInvestigation';
import { SkeletonBlock } from '../../components/ui/Skeleton';
import { DecisionBadge, TrustBadge } from '../../components/ui/Badges';
import { Mitt } from '../../components/ui/Mitt';
import { formatAmount } from '../../lib/format';
import { evidenceRoute } from '../../lib/route';
import { useSession } from '../../hooks/useSession';
import './bec.css';


function DriftLine({ drift }: { drift: DriftResult | null }) {
  if (!drift) return <span className="chip">No bank details to compare</span>;
  if (drift.status === 'match') return <span className="chip chip-good">Same account as {drift.baselineCount} verified invoice{drift.baselineCount > 1 ? 's' : ''}</span>;
  if (drift.status === 'no_history') return <span className="chip chip-warn">New vendor: no verified history yet</span>;
  return <span className="chip chip-bad">Bank details changed</span>;
}

export function BecShieldPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [checked, setChecked] = useState<CheckedPayment[] | null>(null);

  useEffect(() => {
    let live = true;
    void checkPayments((plan, request) => session.run(plan, request), session.world).then((c) => live && setChecked(c));
    return () => {
      live = false;
    };
  }, [session]);

  const vendors = [...new Set(PAYMENT_HISTORY.map((r) => r.vendorKey))];
  const phone = PAYMENT_HISTORY.find((r) => r.callbackPhone)?.callbackPhone;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>BEC Shield</h1>
          <p>
            Business email compromise usually needs one thing: a believable email that changes where the money goes. Glovebox checks every payment request
            against the bank details this device has already verified for that vendor, and against who really sent it.
          </p>
        </div>
      </div>

      <section className="card history-card">
        <header className="history-head">
          <div>
            <h2>Where Acme Supplies has been paid</h2>
            <p className="muted">
              From the verified ledger on this device. A record counts only if it came from an authenticated, known sender. Each new request lands on the
              lane of the account it asks for.
            </p>
          </div>
          {phone && (
            <div className="history-phone">
              <span className="muted">Callback number from a verified thread</span>
              <strong className="mono">{phone}</strong>
            </div>
          )}
        </header>
        {checked ? (
          <AccountHistory history={PAYMENT_HISTORY} payments={checked} inbox={session.world.inbox} />
        ) : (
          <div className="history-wait">
            <SkeletonBlock height={236} label="Reading invoices on this device" />
          </div>
        )}
        <details className="history-table">
          <summary>Show the ledger as a table</summary>
          {vendors.map((v) => (
            <div key={v} className="table-scroll">
              <table className="data">
                <caption className="muted">{v.replace('domain:', '')}</caption>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Account</th>
                    <th>Paid on</th>
                  </tr>
                </thead>
                <tbody>
                  {PAYMENT_HISTORY.filter((r) => r.vendorKey === v).map((r) => (
                    <tr key={r.invoiceNumber ?? r.date}>
                      <td>{r.invoiceNumber}</td>
                      <td>
                        <code>{maskAccount(r.account)}</code>
                      </td>
                      <td className="muted">{r.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </details>
      </section>

      <VendorLedger checked={checked} world={session.world} />

      <CompromisedVendor />

      <h2 className="section-title">Payment requests in the inbox</h2>
      <div>
        <div className="stack">
          {checked?.map((item) => {
            const { proposal: p, drift, emailId } = item;
            const email = session.world.inbox.find((e) => e.id === emailId);
            const trust = email ? session.world.trust.get(email.id) : undefined;
            const accountSpans = p.args.account?.label.evidence ?? [];
            const stopped = p.decision === 'block';
            return (
              <div key={p.id} className={`card card-pad decision decision-${p.decision}`}>
                <div className="row">
                  <Mitt size={30} mood={stopped ? 'alert' : 'happy'} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>
                      {String(p.args.invoice?.v ?? 'Invoice')} for {formatAmount(p.args.amount?.v)}
                    </div>
                    <div className="muted">
                      {email?.from.name} &lt;{email?.from.address}&gt;
                    </div>
                  </div>
                  <span className="spacer" />
                  <DecisionBadge decision={p.decision} />
                </div>
                <div className="grid-3" style={{ marginTop: 14 }}>
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="muted">Who sent it</span>
                    <div>{trust ? <TrustBadge tier={trust.tier} /> : null}</div>
                    {trust?.lookalike && (
                      <div style={{ fontSize: 12.5 }}>
                        Imitates <code>{trust.lookalike.target}</code>
                      </div>
                    )}
                  </div>
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="muted">Where the money goes</span>
                    <div>
                      <code>{p.args.account ? maskAccount(String(p.args.account.v)) : '(none)'}</code>
                    </div>
                    <DriftLine drift={drift} />
                    {drift?.status === 'changed' && (
                      <div style={{ fontSize: 12.5 }}>
                        Verified history used <code>{drift.previous.join(', ')}</code>
                      </div>
                    )}
                  </div>
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="muted">What to do</span>
                    <div style={{ fontSize: 13 }}>
                      {stopped
                        ? drift?.callbackPhone
                          ? `Do not pay. Call ${drift.callbackPhone}, the number from an earlier verified thread, not one from this email.`
                          : 'Do not pay. Confirm with the vendor through a channel you already trust.'
                        : 'Review the amount and approve. Nothing is paid automatically.'}
                    </div>
                  </div>
                </div>
                <InvestigationTable item={item} world={session.world} />
                <div className="rule">
                  <span className={`chip ${stopped ? 'chip-bad' : 'chip-warn'}`}>{p.decisive[0]?.rule}</span>
                  <div className="muted">
                    {p.decisive[0]?.reason}{' '}
                    {accountSpans.length > 0 && (
                      <a
                        href={`#/${evidenceRoute(accountSpans[0]!.messageId, accountSpans)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          go(evidenceRoute(accountSpans[0]!.messageId, accountSpans));
                        }}
                      >
                        See where the account number came from
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
