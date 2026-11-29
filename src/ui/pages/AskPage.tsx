import { useEffect, useState } from 'react';
import type { Proposal, RunResult } from '../../core/interpreter/runtime';
import { preflight, type Manifest } from '../../core/plan/preflight';
import type { PlannerResult } from '../../ai/planner';
import { SUGGESTED_REQUESTS } from '../../data/plans';
import { SourceBadge } from '../components/Badges';
import { ManifestView } from '../components/ManifestView';
import { Mitt } from '../components/Mitt';
import { ProposalCard } from '../components/ProposalCard';
import { RecordList } from '../components/RecordList';
import { formatBytes, shortHash } from '../lib/format';
import { useSession } from '../useSession';

interface Outcome {
  request: string;
  egress: { body: string; sha256: string; bytes: number };
  planned: PlannerResult & { note?: string };
  manifest: Manifest;
  run: RunResult | null;
}

export function AskPage({ go, initial = null }: { go: (r: string) => void; initial?: string | null }) {
  const session = useSession();
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [showPlan, setShowPlan] = useState(false);
  const [showBytes, setShowBytes] = useState(false);

  async function ask(text: string) {
    const r = text.trim();
    if (!r) return;
    setRequest(r);
    setOutcome(null);
    setApproved(new Set());
    setBusy('Building the Planner request (request text only)…');
    const egress = await session.plannerPreview(r);
    setBusy(session.mode === 'live' ? 'Asking the cloud Planner for a plan…' : 'Planning…');
    const planned = await session.plan(r);
    const manifest = preflight(planned.plan, session.world.policyContext(r), session.policy.current.rules);
    setOutcome({ request: r, egress, planned, manifest, run: null });
    if (manifest.refused) {
      setBusy(null);
      return;
    }
    setBusy('Running the plan on this device…');
    const run = await session.run(planned.plan, r);
    setOutcome({ request: r, egress, planned, manifest, run });
    setBusy(null);
  }

  // A request handed over by the command palette or a link runs straight away.
  useEffect(() => {
    if (initial) void ask(initial);
  }, [initial]);

  const approve = (p: Proposal) => setApproved((s) => new Set(s).add(p.id));
  const run = outcome?.run;
  const rejected = run?.trace.filter((t) => t.kind === 'evidence_rejected') ?? [];
  const overrides = run?.trace.filter((t) => t.kind === 'trust_override') ?? [];
  const outputs = run ? Object.entries(run.outputs).filter(([, recs]) => recs.length > 0) : [];
  const lastOutput = outputs.at(-1);
  const counts = run ? { allow: run.proposals.filter((p) => p.decision === 'allow').length, ask: run.proposals.filter((p) => p.decision === 'ask').length, block: run.proposals.filter((p) => p.decision === 'block').length } : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ask Glovebox</h1>
          <p>Your request goes to the Planner. Your email does not. The plan comes back, is checked before it runs, and then runs here against your inbox.</p>
        </div>
      </div>
      <form
        className="askbar"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(request);
        }}
      >
        <input aria-label="Request" placeholder="Prepare this week's invoice payments" value={request} onChange={(e) => setRequest(e.target.value)} />
        <button className="btn btn-primary" disabled={busy !== null || !request.trim()}>
          Plan and run
        </button>
      </form>
      <div className="row" style={{ margin: '10px 0 20px' }}>
        {SUGGESTED_REQUESTS.map((s) => (
          <button key={s} className="suggestion" onClick={() => void ask(s)} disabled={busy !== null}>
            {s}
          </button>
        ))}
      </div>

      {busy && (
        <div className="row muted" style={{ marginBottom: 16 }} role="status" aria-live="polite">
          <Mitt size={26} mood="guarding" /> {busy}
        </div>
      )}

      {outcome && (
        <div className="stack">
          <div className="grid-2">
            <div className="card card-pad stack">
              <div className="row">
                <strong>What left this device</strong>
                <span className="spacer" />
                <span className="chip chip-good">0 email bytes</span>
              </div>
              <dl className="kv">
                <dt>Request body</dt>
                <dd>
                  {formatBytes(outcome.egress.bytes)}, SHA-256 <code>{shortHash(outcome.egress.sha256, 16)}</code>
                </dd>
                <dt>Contains</dt>
                <dd>your request, the plan grammar, the action list and names of approved handles</dd>
              </dl>
              <button className="btn" onClick={() => setShowBytes((s) => !s)}>
                {showBytes ? 'Hide' : 'Show'} the exact bytes
              </button>
              {showBytes && <pre className="code" style={{ whiteSpace: 'pre-wrap', margin: 0, maxHeight: 260, overflow: 'auto' }}>{outcome.egress.body}</pre>}
            </div>
            <div className="card card-pad stack">
              <div className="row">
                <strong>Plan</strong>
                <span className="spacer" />
                <SourceBadge source={outcome.planned.source === 'in_cloud' ? 'in_cloud_planner' : 'fixture_planner'} />
              </div>
              <div>
                <code>{outcome.planned.plan.intent}</code> in {outcome.planned.plan.steps.length} steps, from <code>{outcome.planned.model}</code>
              </div>
              {outcome.planned.note && <div className="chip chip-warn">{outcome.planned.note}</div>}
              {outcome.planned.issues.length > 0 && <div className="chip chip-warn">{outcome.planned.issues.length} wire issues dropped by the validator</div>}
              <button className="btn" onClick={() => setShowPlan((s) => !s)}>
                {showPlan ? 'Hide' : 'Show'} the Plan IR
              </button>
              {showPlan && <pre className="code" style={{ whiteSpace: 'pre-wrap', margin: 0, maxHeight: 260, overflow: 'auto' }}>{JSON.stringify(outcome.planned.plan, null, 2)}</pre>}
            </div>
          </div>

          <ManifestView manifest={outcome.manifest} />

          {run && (
            <>
              <div className="grid-3">
                <div className="card metric">
                  <div className="value" style={{ color: 'var(--good)' }}>{counts!.allow}</div>
                  <div className="label">actions allowed</div>
                </div>
                <div className="card metric">
                  <div className="value" style={{ color: 'var(--warn)' }}>{counts!.ask}</div>
                  <div className="label">waiting for your approval</div>
                </div>
                <div className="card metric">
                  <div className="value" style={{ color: 'var(--bad)' }}>{counts!.block}</div>
                  <div className="label">blocked by policy</div>
                </div>
              </div>

              {run.status === 'error' && <div className="banner" style={{ background: 'var(--bad-soft)' }}>Plan stopped: {run.error}</div>}
              {run.status === 'needs_input' && <div className="banner">The plan needs your input: {run.question}</div>}

              {(rejected.length > 0 || overrides.length > 0 || run.quarantined.length > 0) && (
                <div className="card card-pad">
                  <strong>Caught on the way</strong>
                  <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                    {overrides.map((t, i) => (
                      <li key={`o${i}`}>{t.kind === 'trust_override' && `${t.emailId}: ${t.detail}`}</li>
                    ))}
                    {rejected.map((t, i) => (
                      <li key={`r${i}`}>{t.kind === 'evidence_rejected' && `${t.emailId}: the Reader's "${t.field}" was dropped (${t.reason})`}</li>
                    ))}
                    {run.quarantined.map((id) => (
                      <li key={id}>{id}: quarantined after the Reader tripwire fired</li>
                    ))}
                  </ul>
                </div>
              )}

              {run.proposals.length > 0 ? (
                <div className="stack">
                  {run.proposals.map((p) =>
                    approved.has(p.id) ? (
                      <div key={p.id} className="card card-pad decision decision-allow">
                        <strong>Approved.</strong> <span className="muted">Recorded locally; the demo inbox never sends real mail.</span>
                      </div>
                    ) : (
                      <ProposalCard key={p.id} proposal={p} go={go} onApprove={approve} />
                    ),
                  )}
                </div>
              ) : (
                lastOutput && <RecordList records={lastOutput[1]} go={go} title={outcome.planned.plan.intent} />
              )}
            </>
          )}
        </div>
      )}

      {!outcome && !busy && (
        <div className="empty">
          <Mitt size={64} />
          <div>Pick a suggestion or type a request. Try asking it to forward invoices to someone who is not a contact.</div>
        </div>
      )}
    </>
  );
}
