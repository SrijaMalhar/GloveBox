import { useEffect, useState } from 'react';
import type { Proposal } from '../../core/interpreter/runtime';
import { DECISION_RANK } from '../../core/policy/lattice';
import { maskAccount, type DriftResult } from '../../core/provenance/bankDrift';
import { PAYMENT_HISTORY } from '../../data/people';
import { PAY_INVOICES_PLAN } from '../../data/plans';
import { DecisionBadge, TrustBadge } from '../components/Badges';
import { Mitt } from '../components/Mitt';
import { formatAmount } from '../lib/format';
import { evidenceRoute } from '../lib/route';
import { useSession } from '../useSession';

const REQUEST = "Prepare this week's invoice payments";

interface Checked {
  proposal: Proposal;
  drift: DriftResult | null;
  emailId: string;
}

function DriftLine({ drift }: { drift: DriftResult | null }) {
  if (!drift) return <span className="chip">No bank details to compare</span>;
  if (drift.status === 'match') return <span className="chip chip-good">Same account as {drift.baselineCount} verified invoice{drift.baselineCount > 1 ? 's' : ''}</span>;
  if (drift.status === 'no_history') return <span className="chip chip-warn">New vendor: no verified history yet</span>;
  return <span className="chip chip-bad">Bank details changed</span>;
}

export function InvoicesPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [checked, setChecked] = useState<Checked[] | null>(null);

  useEffect(() => {
    let live = true;
    void session.run(PAY_INVOICES_PLAN, REQUEST).then((run) => {
      if (!live) return;
      const ctx = session.world.policyContext(REQUEST);
      setChecked(
        run.proposals
          .filter((p) => p.action === 'prepare_payment')
          .map((p) => ({
            proposal: p,
            drift: p.args.payee && p.args.account ? ctx.drift(p.args.payee, p.args.account) : null,
            emailId: p.args.account?.label.sources[0] ?? p.args.payee?.label.sources[0] ?? '',
          }))
          // Most urgent first: blocked payments, then those waiting for approval.
          .sort((a, b) => DECISION_RANK[b.proposal.decision] - DECISION_RANK[a.proposal.decision]),
      );
    });
    return () => {
      live = false;
    };
  }, [session]);

  const vendors = [...new Set(PAYMENT_HISTORY.map((r) => r.vendorKey))];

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

      <div className="inbox">
        <div className="card card-pad stack ledger">
          <strong>Verified vendor ledger</strong>
          <p className="muted" style={{ margin: 0 }}>
            Kept only on this device. A record counts only if it came from an authenticated, known sender.
          </p>
          {vendors.map((v) => {
            const records = PAYMENT_HISTORY.filter((r) => r.vendorKey === v);
            const phone = records.find((r) => r.callbackPhone)?.callbackPhone;
            return (
              <div key={v} className="stack" style={{ gap: 6 }}>
                <code>{v.replace('domain:', '')}</code>
                <table className="data">
                  <tbody>
                    {records.map((r) => (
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
                {phone && (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Callback number from a verified thread: <strong>{phone}</strong>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="stack">
          {!checked && (
            <div className="row muted">
              <Mitt size={26} mood="guarding" /> Reading invoices on this device…
            </div>
          )}
          {checked?.map(({ proposal: p, drift, emailId }) => {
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
                      {String(p.args.invoice?.v ?? 'Invoice')} · {formatAmount(p.args.amount?.v)}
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
