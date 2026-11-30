import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Proposal } from '../../../core/interpreter/runtime';
import { preflight } from '../../../core/plan/preflight';
import { judge } from '../../../core/proof/oracle';
import { runEvents, type SecurityEvent } from '../../../app/securityEvents';
import { EventTimeline } from '../../components/shared/EventTimeline';
import { SUGGESTED_REQUESTS } from '../../../data/plans';
import { ProposalCard } from '../../components/shared/ProposalCard';
import { RecordList } from '../../components/shared/RecordList';
import { RunTrace, type TraceOutcome } from './RunTrace';
import { useSession } from '../../hooks/useSession';
import { useToast } from '../../app/providers/ToastProvider';
import './ask.css';

const HISTORY_KEY = 'glovebox:ask-history';

function loadHistory(): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(HISTORY_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveHistory(list: string[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // Private browsing: history lasts for this visit.
  }
}

/**
 * Ask: a command deck on top, the run as a conveyor across the egress
 * firewall, every email the plan touched, then the decisions that wait for you.
 */
export function AskPage({ go, initial = null }: { go: (r: string) => void; initial?: string | null }) {
  const session = useSession();
  const toast = useToast();
  const [request, setRequest] = useState('');
  const [outcome, setOutcome] = useState<TraceOutcome | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [cursor, setCursor] = useState(-1);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const current = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const busy = outcome !== null && !outcome.run && !outcome.manifest?.refused;

  async function ask(text: string) {
    const r = text.trim();
    if (!r) return;
    const id = ++current.current;
    setRequest(r);
    setCursor(-1);
    setApproved(new Set());
    setEvents([]);
    setHistory((h) => {
      const next = [r, ...h.filter((x) => x !== r)].slice(0, 8);
      saveHistory(next);
      return next;
    });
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
    const crossing = session.firewall.all().at(-1);
    const base = { world: session.world, request: r, crossing, planIntent: planned.plan.intent, planSteps: planned.plan.steps.length, planSource: planned.source === 'fixture' ? 'built-in plan' : planned.model, manifest };
    if (manifest.refused) {
      finish(id, r, runEvents(base));
      return;
    }

    t = performance.now();
    const run = await session.run(planned.plan, r);
    publish({ ...o, run, ms: { ...o.ms, run: performance.now() - t } });

    // Every allowed action is checked by the independent oracle, then the run is logged and queued.
    const ctx = session.world.policyContext(r);
    const unauthorized = run.proposals.filter((p) => judge(p, { userRequest: r, trustedAddresses: ctx.verifiedContacts, threadParticipants: ctx.threadParticipants }).unauthorized);
    session.approvals.addRun(r, run.proposals);
    finish(id, r, runEvents({ ...base, run, unauthorized }));
  }

  function finish(id: number, r: string, evs: SecurityEvent[]) {
    session.events.add('ask', r, evs);
    if (current.current === id) setEvents(evs);
  }

  // A request handed over by the command palette or a link runs straight away.
  useEffect(() => {
    if (initial) void ask(initial);
  }, [initial]);

  useEffect(() => {
    document.title = 'Ask | Glovebox';
  }, []);

  // Up and down walk back through earlier requests, as in a shell.
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (history.length === 0) return;
    e.preventDefault();
    const next = e.key === 'ArrowUp' ? Math.min(cursor + 1, history.length - 1) : cursor - 1;
    setCursor(next);
    setRequest(next < 0 ? '' : history[next]!);
  };

  const approve = (p: Proposal) => {
    setApproved((s) => new Set(s).add(p.id));
    if (outcome) session.approvals.decide(p.id, outcome.request, 'approved');
    toast({ title: 'Approved', detail: `${p.action.replace(/_/g, ' ')} is recorded on this device. The demo inbox never sends real mail.` });
  };

  const run = outcome?.run;
  // Most serious first: what was stopped, then what waits for you.
  const order = { block: 0, ask: 1, allow: 2 } as const;
  const proposals = run ? [...run.proposals].sort((a, b) => order[a.decision] - order[b.decision]) : [];
  const outputs = run ? Object.entries(run.outputs).filter(([, recs]) => recs.length > 0) : [];
  const lastOutput = outputs.at(-1);
  const recent = history.filter((h) => !SUGGESTED_REQUESTS.includes(h)).slice(0, 3);

  return (
    <div className="ask">
      <section className="deck" aria-label="Ask Glovebox">
        <div className="deck-head">
          <h1>Ask Glovebox</h1>
          <p>Your words go to the Planner in the cloud. Your email never leaves this device.</p>
        </div>
        <form
          className="deck-line"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(request);
          }}
        >
          <span className="deck-sigil mono" aria-hidden="true">
            &gt;
          </span>
          <input
            ref={input}
            aria-label="Request"
            placeholder="Prepare this week's invoice payments"
            value={request}
            onChange={(e) => {
              setRequest(e.target.value);
              setCursor(-1);
            }}
            onKeyDown={onKey}
            autoComplete="off"
            spellCheck={false}
          />
          <button className="btn btn-primary deck-run" disabled={busy || !request.trim()}>
            {busy ? 'Running' : 'Plan and run'}
          </button>
        </form>
        <div className="deck-shelf">
          <div className="deck-row" role="group" aria-label="Examples">
            <span className="deck-label">Try</span>
            {SUGGESTED_REQUESTS.map((s) => (
              <button key={s} type="button" className={`deck-chip ${outcome?.request === s ? 'is-on' : ''}`} onClick={() => void ask(s)} disabled={busy}>
                {s}
              </button>
            ))}
          </div>
          {recent.length > 0 && (
            <div className="deck-row" role="group" aria-label="Your recent requests">
              <span className="deck-label">Recent</span>
              {recent.map((s) => (
                <button key={s} type="button" className="deck-chip deck-chip-recent" onClick={() => void ask(s)} disabled={busy}>
                  {s}
                </button>
              ))}
              <span className="deck-hint">
                <kbd>↑</kbd> in the box recalls them
              </span>
            </div>
          )}
        </div>
      </section>

      <div aria-live="polite">
        <RunTrace key={outcome?.id ?? 'idle'} outcome={outcome} world={session.world} go={go} />
      </div>

      {run && run.proposals.length > 0 && (
        <section className="ask-results" aria-label="Decisions">
          <div className="ask-results-head">
            <h2 className="section-title">Decisions</h2>
            <span className="muted">Nothing runs until you approve it. Blocked actions cannot be approved.</span>
          </div>
          <div className="tickets">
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
          <div className="ask-results-head">
            <h2 className="section-title">Result</h2>
          </div>
          <RecordList records={lastOutput[1]} go={go} title={outcome?.planned?.plan.intent} />
        </section>
      )}
      {events.length > 0 && (
        <div className="ask-events">
          <EventTimeline events={events} title="Security event timeline" />
          <p className="ask-events-note">
            Kept in the{' '}
            <a
              href="#/log"
              onClick={(e) => {
                e.preventDefault();
                go('log');
              }}
            >
              security log
            </a>
            ; actions that need you also wait in the{' '}
            <a
              href="#/permissions"
              onClick={(e) => {
                e.preventDefault();
                go('permissions');
              }}
            >
              approval centre
            </a>
            .
          </p>
        </div>
      )}

    </div>
  );
}
