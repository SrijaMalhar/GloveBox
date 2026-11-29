import { useEffect, useRef, useState } from 'react';
import type { Proposal } from '../../../core/interpreter/runtime';
import { preflight } from '../../../core/plan/preflight';
import { SUGGESTED_REQUESTS } from '../../../data/plans';
import { ProposalCard } from '../../components/shared/ProposalCard';
import { RecordList } from '../../components/shared/RecordList';
import { RunTrace, TracePreview, type TraceOutcome } from './RunTrace';
import { useSession } from '../../hooks/useSession';
import { useToast } from '../../app/providers/ToastProvider';
import './ask.css';

export function AskPage({ go, initial = null }: { go: (r: string) => void; initial?: string | null }) {
  const session = useSession();
  const toast = useToast();
  const [request, setRequest] = useState('');
  const [outcome, setOutcome] = useState<TraceOutcome | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const current = useRef(0);
  const busy = outcome !== null && !outcome.run && !outcome.manifest?.refused;

  async function ask(text: string) {
    const r = text.trim();
    if (!r) return;
    const id = ++current.current;
    setRequest(r);
    setApproved(new Set());
    let o: TraceOutcome = { id, request: r, ms: {} };
    const publish = (next: TraceOutcome) => {
      o = next;
      if (current.current === id) setOutcome(next);
    };
    publish(o);

    let t = performance.now();
    const egress = await session.plannerPreview(r);
    publish({ ...o, egress, ms: { ...o.ms, request: performance.now() - t } });

    t = performance.now();
    const planned = await session.plan(r);
    publish({ ...o, planned, crossing: session.firewall.all().at(-1), ms: { ...o.ms, plan: performance.now() - t } });

    t = performance.now();
    const manifest = preflight(planned.plan, session.world.policyContext(r), session.policy.current.rules);
    publish({ ...o, manifest, ms: { ...o.ms, preflight: performance.now() - t } });
    if (manifest.refused) return;

    t = performance.now();
    const run = await session.run(planned.plan, r);
    publish({ ...o, run, ms: { ...o.ms, run: performance.now() - t } });
  }

  // A request handed over by the command palette or a link runs straight away.
  useEffect(() => {
    if (initial) void ask(initial);
  }, [initial]);

  const approve = (p: Proposal) => {
    setApproved((s) => new Set(s).add(p.id));
    toast({ title: 'Approved', detail: `${p.action.replace(/_/g, ' ')} is recorded on this device. The demo inbox never sends real mail.` });
  };
  const run = outcome?.run;
  // Most serious first: what was stopped, then what waits for you.
  const order = { block: 0, ask: 1, allow: 2 } as const;
  const proposals = run ? [...run.proposals].sort((a, b) => order[a.decision] - order[b.decision]) : [];
  const outputs = run ? Object.entries(run.outputs).filter(([, recs]) => recs.length > 0) : [];
  const lastOutput = outputs.at(-1);

  return (
    <div className="ask">
      <div className="page-head">
        <div>
          <h1>Ask Glovebox</h1>
          <p>Your words go to the Planner in the cloud. Your email stays on this device. Every stage of the run is traced below.</p>
        </div>
      </div>

      <form
        className="prompt"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(request);
        }}
      >
        <span className="prompt-sigil mono" aria-hidden="true">
          &gt;
        </span>
        <input
          aria-label="Request"
          placeholder="Prepare this week's invoice payments"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <button className="btn btn-primary" disabled={busy || !request.trim()}>
          Plan and run
        </button>
      </form>
      <div className="prompt-suggestions">
        <span className="prompt-try">Try</span>
        {SUGGESTED_REQUESTS.map((s) => (
          <button key={s} type="button" className="suggestion" onClick={() => void ask(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>

      <div aria-live="polite">{outcome ? <RunTrace key={outcome.id} outcome={outcome} world={session.world} go={go} /> : <TracePreview />}</div>

      {run && run.proposals.length > 0 && (
        <section className="ask-results" aria-label="Decisions">
          <h2 className="section-title">Decisions</h2>
          <div className="stack">
            {proposals.map((p) =>
              approved.has(p.id) ? (
                <div key={p.id} className="card card-pad decision decision-allow">
                  <strong>Approved.</strong> <span className="muted">Recorded locally; the demo inbox never sends real mail.</span>
                </div>
              ) : (
                <ProposalCard key={p.id} proposal={p} go={go} onApprove={approve} />
              ),
            )}
          </div>
        </section>
      )}
      {run && run.proposals.length === 0 && lastOutput && (
        <section className="ask-results" aria-label="Result">
          <h2 className="section-title">Result</h2>
          <RecordList records={lastOutput[1]} go={go} title={outcome?.planned?.plan.intent} />
        </section>
      )}
    </div>
  );
}
