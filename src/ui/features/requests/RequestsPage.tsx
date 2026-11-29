import { useEffect, useState } from 'react';
import type { Rec, RunResult } from '../../../core/interpreter/runtime';
import type { Plan } from '../../../core/plan/ir';
import { TRUST_RANK, type Value } from '../../../core/types';
import { TrustBadge } from '../../components/ui/Badges';
import { ProposalCard } from '../../components/shared/ProposalCard';
import { showValue } from '../../lib/format';
import { evidenceRoute } from '../../lib/route';
import { useSession } from '../../hooks/useSession';
import { useToast } from '../../app/providers/ToastProvider';
import { Skeleton } from '../../components/ui/Skeleton';

const EXTRACT_REQUESTS: Plan = {
  version: 1,
  intent: 'List requests',
  steps: [
    { op: 'select', out: 'unread', unreadOnly: true },
    { op: 'extract', out: 'requests', input: 'unread', kind: 'request' },
  ],
};

const TIER_PHRASE: Record<string, string> = {
  authenticated_stranger: 'an authenticated but unknown',
  unauthenticated: 'an unauthenticated',
  lookalike: 'a lookalike',
};

const KIND_TEXT: Record<string, string> = { schedule: 'Meeting', send_file: 'Send a file', reply_info: 'Needs a reply', pay: 'Payment', other: 'Other' };

export function RequestsPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const toast = useToast();
  const [records, setRecords] = useState<Rec[] | null>(null);
  const [handles, setHandles] = useState<Record<string, string>>({});
  const [used, setUsed] = useState<{ handle: string; request: string; run: RunResult } | null>(null);

  useEffect(() => {
    // Emails that ask for nothing extract no fields; only real requests are listed.
    void session.run(EXTRACT_REQUESTS, 'List my requests').then((r) => setRecords((r.outputs.requests ?? []).filter((rec) => rec.fields.summary || rec.fields.fileName || rec.fields.recipient)));
  }, [session]);

  const approve = (rec: Rec) => {
    const fields: Record<string, Value> = { ...rec.fields, from: { v: rec.email.from.address, label: rec.label }, id: { v: rec.email.id, label: rec.label } };
    const name = session.approveHandle('request', fields, rec.email.id);
    setHandles((h) => ({ ...h, [rec.email.id]: name }));
    toast({ title: `Approved as ${name}`, detail: 'The Planner can now refer to it by name. It never sees the values.' });
  };

  const use = async (handle: string) => {
    const request = `Send the files ${handle} asked for`;
    const planned = await session.plan(request);
    const run = await session.run(planned.plan, request);
    setUsed({ handle, request, run });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Requests</h1>
          <p>
            What people are asking you for, read on this device. Approving one gives it a name like <code>$req1</code>. The Planner can then refer to it by
            name, but it never sees the values, and anything it does with them still passes the policy.
          </p>
        </div>
      </div>
      {!records && (
        <div className="stack">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card card-pad">
              <Skeleton lines={3} label={i === 0 ? 'Reading requests on this device' : 'Loading'} />
            </div>
          ))}
        </div>
      )}
      <div className="stack">
        {records?.length === 0 && <div className="empty">No open requests in your unread mail.</div>}
        {records?.map((rec) => {
          const kind = rec.fields.requestKind ? String(rec.fields.requestKind.v) : 'other';
          const weak = TRUST_RANK[rec.label.tier] < TRUST_RANK.verified_contact;
          const handle = handles[rec.email.id];
          const spans = Object.values(rec.fields).flatMap((v) => v.label.evidence);
          return (
            <div key={rec.email.id} className="card card-pad stack">
              <div className="row">
                <span className="chip chip-accent">{KIND_TEXT[kind] ?? kind}</span>
                <strong>{rec.email.from.name}</strong>
                <span className="muted">{rec.email.from.address}</span>
                <span className="spacer" />
                <TrustBadge tier={rec.label.tier} />
              </div>
              <dl className="kv">
                {Object.entries(rec.fields)
                  .filter(([k]) => k !== 'requestKind')
                  .map(([k, v]) => (
                    <div key={k} style={{ display: 'contents' }}>
                      <dt>{k}</dt>
                      <dd>{showValue(v)}</dd>
                    </div>
                  ))}
              </dl>
              <div className="row">
                {handle ? (
                  <>
                    <span className="chip chip-good">Approved as {handle}</span>
                    {kind === 'send_file' && (
                      <button className="btn" onClick={() => void use(handle)}>
                        Ask Glovebox: "Send the files {handle} asked for"
                      </button>
                    )}
                  </>
                ) : (
                  <button className={`btn ${weak ? 'btn-danger' : ''}`} onClick={() => approve(rec)}>
                    Approve as a handle
                  </button>
                )}
                <a
                  href={`#/${evidenceRoute(rec.email.id, spans)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    go(evidenceRoute(rec.email.id, spans));
                  }}
                >
                  Show evidence
                </a>
                {weak && !handle && (
                  <span className="muted" style={{ fontSize: 12.5 }}>
                    Careful: approving vouches for text from {TIER_PHRASE[rec.label.tier] ?? 'this'} sender with your own authority.
                  </span>
                )}
              </div>
              {used && handles[rec.email.id] === used.handle && (
                <div className="stack" style={{ marginTop: 6 }}>
                  <div className="muted">
                    The Planner received only "{used.request}" and the handle's field names: {session.handleDescriptors()[used.handle]?.fields.join(', ')}.
                  </div>
                  {used.run.status === 'error' && <div className="chip chip-bad">{used.run.error}</div>}
                  {used.run.proposals.map((p) => (
                    <ProposalCard key={p.id} proposal={p} go={go} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
