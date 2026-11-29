import type { CheckedPayment } from '../../../app/payments';
import { maskAccount, normalizeAccount, type PaymentRecord } from '../../../core/provenance/bankDrift';
import type { Email } from '../../../core/email';

const W = 980;
const LABEL_W = 150;
const RIGHT = 130;
const LANE_H = 64;
const TOP = 34;

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const VERDICT: Record<string, { color: string; text: string }> = {
  block: { color: '#c0392b', text: 'blocked' },
  ask: { color: '#b07a12', text: 'asks you' },
  allow: { color: '#18794e', text: 'allowed' },
};

interface Lane {
  account: string;
  history: PaymentRecord[];
  requests: Array<{ payment: CheckedPayment; email: Email | undefined }>;
}

/**
 * Where a vendor's money has gone, one lane per bank account. Verified past
 * payments sit on their account's lane; each new request lands on the lane of
 * the account it asks for. A request on a lane with no history is bank drift.
 */
export function AccountHistory({ history, payments, inbox }: { history: PaymentRecord[]; payments: CheckedPayment[]; inbox: Email[] }) {
  const lanes: Lane[] = [];
  const laneFor = (account: string) => {
    const key = normalizeAccount(account);
    let lane = lanes.find((l) => normalizeAccount(l.account) === key);
    if (!lane) {
      lane = { account, history: [], requests: [] };
      lanes.push(lane);
    }
    return lane;
  };
  for (const r of history.filter((h) => h.verified)) laneFor(r.account).history.push(r);
  for (const p of payments) {
    const account = p.proposal.args.account?.v;
    if (typeof account === 'string') laneFor(account).requests.push({ payment: p, email: inbox.find((e) => e.id === p.emailId) });
  }

  const dates = [...history.map((h) => Date.parse(h.date)), ...lanes.flatMap((l) => l.requests.map((r) => Date.parse(r.email?.date ?? '')))].filter(Number.isFinite);
  const start = new Date(Math.min(...dates));
  start.setUTCDate(1);
  const end = Math.max(...dates) + 6 * DAY;
  const x = (t: number) => LABEL_W + ((t - start.getTime()) / (end - start.getTime())) * (W - LABEL_W - RIGHT);
  const H = TOP + lanes.length * LANE_H + 28;
  const axisY = TOP + lanes.length * LANE_H + 4;

  const ticks: number[] = [];
  for (const d = new Date(start); d.getTime() <= end; d.setUTCMonth(d.getUTCMonth() + 1)) ticks.push(d.getTime());

  return (
    <figure className="history-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="history-title history-desc">
        <title id="history-title">Bank accounts this vendor has been paid to</title>
        <desc id="history-desc">
          {lanes
            .map((l) => `${maskAccount(l.account)}: ${l.history.length} verified payments, ${l.requests.length} new request${l.requests.length === 1 ? '' : 's'}`)
            .join('. ')}
        </desc>

        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={TOP - 14} y2={axisY} stroke="#e2e7ed" />
            <text x={x(t) + 4} y={axisY + 16} className="hc-tick">
              {MONTHS[new Date(t).getUTCMonth()]}
            </text>
          </g>
        ))}

        {lanes.map((lane, i) => {
          const y = TOP + i * LANE_H + LANE_H / 2;
          const known = lane.history.length > 0;
          const xs = lane.history.map((h) => x(Date.parse(h.date)));
          return (
            <g key={lane.account}>
              <text x={0} y={y - 4} className="hc-account">
                {maskAccount(lane.account)}
              </text>
              <text x={0} y={y + 13} className="hc-sub">
                {known ? `${lane.history.length} verified payments` : 'never paid before'}
              </text>
              {known ? (
                <line x1={Math.min(...xs)} x2={W - RIGHT + 10} y1={y} y2={y} stroke="#14213d" strokeWidth={2} />
              ) : (
                <line x1={LABEL_W} x2={W - RIGHT + 10} y1={y} y2={y} stroke="#b8c1cd" strokeWidth={1.5} strokeDasharray="4 5" />
              )}
              {lane.history.map((h, k) => (
                <g key={h.invoiceNumber ?? h.date}>
                  <title>{`${h.invoiceNumber}, paid to ${maskAccount(h.account)} on ${h.date}, from a verified sender`}</title>
                  <rect x={x(Date.parse(h.date)) - 5} y={y - 5} width={10} height={10} fill="#14213d" />
                  <text x={x(Date.parse(h.date))} y={y + (k % 2 ? 22 : -12)} textAnchor="middle" className="hc-point">
                    {h.invoiceNumber}
                  </text>
                </g>
              ))}
              {lane.requests.map(({ payment, email }) => {
                const v = VERDICT[payment.proposal.decision]!;
                const px = x(Date.parse(email?.date ?? ''));
                return (
                  <g key={payment.proposal.id}>
                    <title>{`${String(payment.proposal.args.invoice?.v ?? 'Request')} from ${email?.from.address}: ${v.text}`}</title>
                    <rect x={px - 7} y={y - 7} width={14} height={14} fill="#fff" stroke={v.color} strokeWidth={2.5} />
                    <rect x={px - 3} y={y - 3} width={6} height={6} fill={v.color} />
                    <text x={px + 14} y={y - 3} className="hc-request">
                      {String(payment.proposal.args.invoice?.v ?? 'Request')}
                    </text>
                    <text x={px + 14} y={y + 12} className="hc-verdict" fill={v.color}>
                      {v.text}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="history-key">
        <span>
          <span className="hk-swatch hk-paid" aria-hidden="true" /> Verified past payment
        </span>
        <span>
          <span className="hk-swatch hk-request" aria-hidden="true" /> New request, marked with the policy’s decision
        </span>
        <span>
          <span className="hk-dash" aria-hidden="true" /> No payment history
        </span>
      </figcaption>
    </figure>
  );
}
