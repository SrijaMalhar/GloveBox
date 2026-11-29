import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlannerResult } from '../../../ai/planner';
import type { Crossing } from '../../../app/firewallLog';
import { decisionCounts, gauntlet, type GauntletRow } from '../../../app/runTrace';
import type { World } from '../../../app/world';
import type { RunResult } from '../../../core/interpreter/runtime';
import type { Manifest } from '../../../core/plan/preflight';
import { TIER_LABEL, type Decision, type TrustTier } from '../../../core/types';
import { formatBytes } from '../../lib/format';
import './runTrace.css';

export interface TraceOutcome {
  id: number;
  request: string;
  egress?: { body: string; sha256: string; bytes: number };
  planned?: PlannerResult & { note?: string };
  crossing?: Crossing;
  manifest?: Manifest;
  run?: RunResult;
  ms: Partial<Record<'request' | 'plan' | 'preflight' | 'run', number>>;
}

type Lamp = 'green' | 'amber' | 'red' | 'blue' | 'grey' | 'busy';

const TIER_LAMP: Record<TrustTier, Lamp> = {
  user: 'green',
  verified_contact: 'green',
  authenticated_stranger: 'grey',
  unauthenticated: 'amber',
  lookalike: 'red',
};

const VERDICT: Record<Decision, { lamp: Lamp; text: string }> = {
  block: { lamp: 'red', text: 'Blocked' },
  ask: { lamp: 'amber', text: 'Asks you' },
  allow: { lamp: 'green', text: 'Allowed' },
};

function ms(n: number | undefined): string | null {
  if (n === undefined) return null;
  return n < 1 ? `${n.toFixed(2)} ms` : n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1)} s`;
}

function Stage({ i, lamp, title, time, children }: { i: number; lamp: Lamp; title: string; time?: number; children?: ReactNode }) {
  return (
    <li className="stage" style={{ '--i': i } as CSSProperties}>
      <span className={`stage-dot dot-${lamp}`} aria-hidden="true" />
      <div className="stage-body">
        <div className="stage-title">{title}</div>
        {children && <div className="stage-facts">{children}</div>}
      </div>
      <span className="stage-ms mono">{ms(time)}</span>
    </li>
  );
}

const COLUMNS = ['Sender trust', 'X-ray', 'Reader', 'Evidence', 'Verdict'];

function Cell({ lamp, row, col, children, title }: { lamp: Lamp; row: number; col: number; children: ReactNode; title?: string }) {
  return (
    <td style={{ '--row': row, '--col': col } as CSSProperties} title={title} data-label={COLUMNS[col]}>
      <span className="cell">
        <span className={`cell-lamp dot-${lamp}`} aria-hidden="true" />
        <span>{children}</span>
      </span>
    </td>
  );
}

/** Each email's path through trust, the X-ray, the Reader, the evidence check and the policy. */
function Gauntlet({ rows, go }: { rows: GauntletRow[]; go: (r: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <div className="gauntlet-wrap">
      <table className="gauntlet">
        <thead>
          <tr>
            <th>Email</th>
            {COLUMNS.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const extracted = r.readerCalls.includes('extract');
            return (
              <tr key={r.emailId}>
                <th scope="row" data-label="Email">
                  <a
                    href={`#/inbox/${r.emailId}`}
                    onClick={(e) => {
                      e.preventDefault();
                      go(`inbox/${r.emailId}`);
                    }}
                  >
                    {r.subject}
                  </a>
                  <span className="g-sender">{r.sender}</span>
                </th>
                <Cell lamp={TIER_LAMP[r.tier]} row={i} col={0}>
                  {TIER_LABEL[r.tier]}
                </Cell>
                <Cell lamp={r.hidden > 0 ? 'red' : 'green'} row={i} col={1}>
                  {r.hidden > 0 ? `${r.hidden} hidden, removed` : 'Clean'}
                </Cell>
                <Cell lamp={r.quarantined ? 'red' : 'blue'} row={i} col={2} title={r.readerSource ? `Reader source: ${r.readerSource}` : undefined}>
                  {r.quarantined ? 'Quarantined' : r.readerCalls.join(', ') || 'Not read'}
                </Cell>
                <Cell lamp={r.dropped.length > 0 ? 'amber' : extracted ? 'green' : 'grey'} row={i} col={3} title={r.dropped.map((d) => `${d.field}: ${d.reason}`).join('\n') || undefined}>
                  {r.dropped.length > 0 ? `${r.dropped.length} field${r.dropped.length > 1 ? 's' : ''} dropped` : extracted ? 'Every field quoted' : 'No fields used'}
                </Cell>
                <Cell lamp={r.verdict ? VERDICT[r.verdict].lamp : 'grey'} row={i} col={4} title={r.rules.join(', ') || undefined}>
                  {r.verdict ? (
                    <>
                      {VERDICT[r.verdict].text}
                      {r.rules.length > 0 && <span className="mono g-rule"> {r.rules.join(' ')}</span>}
                    </>
                  ) : (
                    'Read only'
                  )}
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The run trace: every stage of a request, in the order it happened, with
 * the measured time of each. Cloud stages sit above the firewall band and
 * device stages below it, as in the app frame.
 */
export function RunTrace({ outcome, world, go }: { outcome: TraceOutcome; world: World; go: (r: string) => void }) {
  const [showBytes, setShowBytes] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const { egress, planned, crossing, manifest, run } = outcome;
  const rows = useMemo(() => (run ? gauntlet(run, world) : []), [run, world]);
  const counts = run ? decisionCounts(run) : null;
  const readerCalls = rows.reduce((n, r) => n + r.readerCalls.length, 0);
  const dropped = rows.reduce((n, r) => n + r.dropped.length, 0);
  const total = Object.values(outcome.ms).reduce((a, b) => a + (b ?? 0), 0);
  const replayPlan = planned?.source === 'fixture';

  return (
    <section className="trace" aria-label="Run trace">
      <header className="trace-head">
        <span className="trace-name">Run trace</span>
        <span className="trace-request">“{outcome.request}”</span>
        <span className="trace-total mono">{run || manifest?.refused ? ms(total) : 'running'}</span>
      </header>

      <div className="trace-zone trace-cloud">
        <div className="zone-label">Cloud</div>
        <ol className="stages">
          <Stage i={0} lamp={egress ? 'green' : 'busy'} title="Your words leave for the Planner" time={outcome.ms.request}>
            {egress ? (
              <>
                <span className="mono">{formatBytes(egress.bytes)}</span>: your request, the plan grammar and the list of allowed actions. SHA-256{' '}
                <span className="mono">{egress.sha256.slice(0, 12)}</span>.{' '}
                <button type="button" className="link-button" onClick={() => setShowBytes((s) => !s)} aria-expanded={showBytes}>
                  {showBytes ? 'Hide the bytes' : 'Show the exact bytes'}
                </button>
                {showBytes && <pre className="code trace-pre">{egress.body}</pre>}
              </>
            ) : (
              'Building the request from your words alone.'
            )}
          </Stage>
          {egress && (
            <Stage i={1} lamp={planned ? (planned.issues.length || planned.note ? 'amber' : 'green') : 'busy'} title="The Planner sends back a plan" time={outcome.ms.plan}>
              {planned ? (
                <>
                  <span className="mono">{planned.plan.intent}</span> in {planned.plan.steps.length} steps,{' '}
                  {replayPlan ? 'from the built-in planner (replay mode)' : <>from <span className="mono">{planned.model}</span></>}.
                  {planned.issues.length > 0 && <> The validator dropped {planned.issues.length} malformed parts.</>}
                  {planned.note && <> {planned.note}</>}{' '}
                  <button type="button" className="link-button" onClick={() => setShowPlan((s) => !s)} aria-expanded={showPlan}>
                    {showPlan ? 'Hide the plan' : 'Show the plan'}
                  </button>
                  {showPlan && <pre className="code trace-pre">{JSON.stringify(planned.plan, null, 2)}</pre>}
                </>
              ) : (
                'Waiting for the Planner.'
              )}
            </Stage>
          )}
        </ol>
      </div>

      <div className={`trace-wall ${crossing && !crossing.emailFree ? 'trace-wall-bad' : ''}`}>
        <span className="trace-port" aria-hidden="true" />
        <span className="trace-wall-name">Egress firewall</span>
        <span className="trace-wall-fact">
          {crossing
            ? crossing.emailFree
              ? <>No email in this request: rebuilt with an empty inbox, the SHA-256 is identical.</>
              : <>This request changed when the inbox changed. Email reached the Planner.</>
            : 'Checking the request.'}
        </span>
      </div>

      <div className="trace-zone trace-device">
        <div className="zone-label">This device</div>
        <ol className="stages">
          {manifest && (
            <Stage i={2} lamp={manifest.refused ? 'red' : 'green'} title={manifest.refused ? 'Preflight refused the plan' : 'Preflight checks the plan before any email is read'} time={outcome.ms.preflight}>
              {manifest.refused ? (
                manifest.refusal
              ) : manifest.actions.length === 0 ? (
                'Read only: this plan cannot take any action.'
              ) : (
                <>
                  Can at most{' '}
                  {manifest.actions.map((a, i) => (
                    <span key={a.path}>
                      {i > 0 && ', '}
                      <span className="mono">{a.action}</span> (worst case {a.worst === 'block' ? 'blocked' : a.worst === 'ask' ? 'asks you' : 'allowed'})
                    </span>
                  ))}
                  . No cloud calls from here on.
                </>
              )}
            </Stage>
          )}
          {manifest && !manifest.refused && (
            <Stage i={3} lamp={run ? (run.status === 'error' ? 'red' : 'green') : 'busy'} title="The plan runs on this device" time={outcome.ms.run}>
              {run ? (
                <>
                  {rows.length} email{rows.length === 1 ? '' : 's'} checked, {readerCalls} Reader call{readerCalls === 1 ? '' : 's'}
                  {dropped > 0 ? `, ${dropped} unquoted field${dropped > 1 ? 's' : ''} thrown away` : ', every field it used quoted the email'}
                  {run.quarantined.length > 0 && `, ${run.quarantined.length} quarantined by the tripwire`}.
                  {run.status === 'error' && <> Stopped: {run.error}</>}
                  {run.status === 'needs_input' && <> Needs your input: {run.question}</>}
                </>
              ) : (
                'Reading the inbox.'
              )}
            </Stage>
          )}
        </ol>
        {run && <Gauntlet rows={rows} go={go} />}
        {run && counts && (
          <ol className="stages">
            <Stage i={5} lamp={counts.block > 0 ? 'red' : counts.ask > 0 ? 'amber' : 'green'} title="The policy decides">
              {run.proposals.length === 0 ? (
                'Nothing to decide: the result is below.'
              ) : (
                <span className="verdicts">
                  <span className="verdict">
                    <span className="dot-red stage-swatch" aria-hidden="true" />
                    <strong className="mono">{counts.block}</strong> blocked
                  </span>
                  <span className="verdict">
                    <span className="dot-amber stage-swatch" aria-hidden="true" />
                    <strong className="mono">{counts.ask}</strong> waiting for you
                  </span>
                  <span className="verdict">
                    <span className="dot-green stage-swatch" aria-hidden="true" />
                    <strong className="mono">{counts.allow}</strong> allowed
                  </span>
                </span>
              )}
            </Stage>
          </ol>
        )}
      </div>
    </section>
  );
}

/** What a run will do, shown before the first one: the same stages, idle. */
export function TracePreview() {
  const steps: Array<{ zone: 'cloud' | 'device'; title: string; text: string }> = [
    { zone: 'cloud', title: 'Your words leave for the Planner', text: 'Only your request, the plan grammar and the action list. Never an email.' },
    { zone: 'cloud', title: 'The Planner sends back a plan', text: 'A small program in a fixed grammar. It names steps, not people or accounts.' },
    { zone: 'device', title: 'Preflight checks the plan', text: 'The policy runs on the plan’s best and worst case before any email is read.' },
    { zone: 'device', title: 'The plan runs on this device', text: 'Each email passes sender trust, the X-ray, the Reader and the evidence check.' },
    { zone: 'device', title: 'The policy decides', text: 'Allow, ask or block for every action, with the rule that decided it.' },
  ];
  return (
    <section className="trace trace-idle" aria-label="What happens when you run a request">
      <header className="trace-head">
        <span className="trace-name">What happens when you run a request</span>
      </header>
      {(['cloud', 'device'] as const).map((zone) => (
        <div key={zone}>
          {zone === 'device' && (
            <div className="trace-wall">
              <span className="trace-port" aria-hidden="true" />
              <span className="trace-wall-name">Egress firewall</span>
              <span className="trace-wall-fact">Nothing derived from email may pass.</span>
            </div>
          )}
          <div className={`trace-zone trace-${zone}`}>
            <div className="zone-label">{zone === 'cloud' ? 'Cloud' : 'This device'}</div>
            <ol className="stages">
              {steps
                .filter((s) => s.zone === zone)
                .map((s, i) => (
                  <Stage key={s.title} i={i} lamp="grey" title={s.title}>
                    {s.text}
                  </Stage>
                ))}
            </ol>
          </div>
        </div>
      ))}
    </section>
  );
}
