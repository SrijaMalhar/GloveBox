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
type StationId = 'words' | 'planner' | 'preflight' | 'reader' | 'evidence' | 'policy';
type StationState = 'idle' | 'busy' | 'done' | 'skipped';

interface Station {
  id: StationId;
  lane: 'cloud' | 'device';
  name: string;
  state: StationState;
  lamp: Lamp;
  value: string;
  caption: string;
  time?: number;
}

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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
                  {r.dropped.length > 0 ? `${plural(r.dropped.length, 'field')} dropped` : extracted ? 'Every field quoted' : 'No fields used'}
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

function stationsOf(o: TraceOutcome | null, rows: GauntletRow[]): Station[] {
  const egress = o?.egress;
  const planned = o?.planned;
  const manifest = o?.manifest;
  const run = o?.run;
  const refused = manifest?.refused ?? false;
  const after = (ready: unknown, done: unknown): StationState => (!o || !ready ? 'idle' : refused && !done ? 'skipped' : done ? 'done' : 'busy');
  const readerCalls = rows.reduce((n, r) => n + r.readerCalls.length, 0);
  const dropped = rows.reduce((n, r) => n + r.dropped.length, 0);
  const counts = run ? decisionCounts(run) : null;
  const replay = planned?.source === 'fixture';

  return [
    {
      id: 'words',
      lane: 'device',
      name: 'Your words',
      state: !o ? 'idle' : egress ? 'done' : 'busy',
      lamp: 'green',
      value: egress ? formatBytes(egress.bytes) : 'Your request',
      caption: 'leaves for the Planner',
      time: o?.ms.request,
    },
    {
      id: 'planner',
      lane: 'cloud',
      name: 'Planner',
      state: after(egress, planned),
      lamp: planned && (planned.issues.length || planned.note) ? 'amber' : 'green',
      value: planned ? plural(planned.plan.steps.length, 'step') : 'A plan',
      caption: planned ? (replay ? 'built-in plan, replay mode' : planned.model) : 'Gemini, reads no email',
      time: o?.ms.plan,
    },
    {
      id: 'preflight',
      lane: 'device',
      name: 'Preflight',
      state: after(planned, manifest),
      lamp: refused ? 'red' : 'green',
      value: !manifest ? 'Worst case' : refused ? 'Refused' : manifest.actions.length ? plural(manifest.actions.length, 'action') : 'Read only',
      caption: manifest && !refused && manifest.actions.length ? 'at most, checked before any email is read' : 'before any email is read',
      time: o?.ms.preflight,
    },
    {
      id: 'reader',
      lane: 'device',
      name: 'Reader',
      state: after(manifest, run),
      lamp: run && run.quarantined.length ? 'red' : 'blue',
      value: run ? plural(rows.length, 'email') : 'Each email',
      caption: run ? `${plural(readerCalls, 'call')} to Gemini Nano` : 'Gemini Nano, no tools',
      time: o?.ms.run,
    },
    {
      id: 'evidence',
      lane: 'device',
      name: 'Evidence',
      state: after(manifest, run),
      lamp: dropped ? 'amber' : 'green',
      value: run ? (dropped ? `${dropped} dropped` : 'All quoted') : 'Quotes only',
      caption: 'every field must quote the email',
    },
    {
      id: 'policy',
      lane: 'device',
      name: 'Policy',
      state: after(manifest, run),
      lamp: counts ? (counts.block ? 'red' : counts.ask ? 'amber' : 'green') : 'green',
      value: counts ? (run!.proposals.length ? (counts.block ? `${counts.block} blocked` : counts.ask ? `${counts.ask} to approve` : `${counts.allow} allowed`) : 'Nothing to do') : 'Decides',
      caption: counts && run!.proposals.length ? `${counts.block} blocked, ${counts.ask} ask you, ${counts.allow} allowed` : 'signed rules in plain code',
    },
  ];
}

function Detail({ id, outcome, rows }: { id: StationId; outcome: TraceOutcome | null; rows: GauntletRow[] }) {
  const o = outcome;
  if (!o) {
    const idle: Record<StationId, [string, string]> = {
      words: ['Your words leave for the Planner', 'Only your request, the plan grammar and the list of allowed actions. Never an email.'],
      planner: ['The Planner sends back a plan', 'A small program in a fixed grammar. It names steps, not people or accounts.'],
      preflight: ['Preflight checks the plan', 'The policy runs on the plan’s best and worst case before any email is read.'],
      reader: ['The plan runs on this device', 'Each email passes sender trust, the X-ray and the quarantined Reader.'],
      evidence: ['Every field must quote the email', 'A value the Reader returns is used only if it appears in the visible text.'],
      policy: ['The policy decides', 'Allow, ask or block for every action, with the rule that decided it.'],
    };
    return (
      <>
        <h3 className="stage-title">{idle[id][0]}</h3>
        <p className="detail-text">{idle[id][1]}</p>
      </>
    );
  }

  const { egress, planned, manifest, run } = o;
  if (id === 'words')
    return (
      <>
        <h3 className="stage-title">What left this device</h3>
        {egress ? (
          <>
            <p className="detail-text">
              <strong className="mono">{formatBytes(egress.bytes)}</strong>: your request, the plan grammar and the list of allowed actions. SHA-256{' '}
              <span className="mono">{egress.sha256.slice(0, 16)}</span>.
            </p>
            <pre className="code trace-pre">{egress.body}</pre>
          </>
        ) : (
          <p className="detail-text">Building the request from your words alone.</p>
        )}
      </>
    );
  if (id === 'planner')
    return (
      <>
        <h3 className="stage-title">The plan that came back</h3>
        {planned ? (
          <>
            <p className="detail-text">
              <span className="mono">{planned.plan.intent}</span> in {plural(planned.plan.steps.length, 'step')},{' '}
              {planned.source === 'fixture' ? 'from the built-in planner (replay mode)' : <>from <span className="mono">{planned.model}</span></>}.
              {planned.issues.length > 0 && <> The validator dropped {plural(planned.issues.length, 'malformed part')}.</>}
              {planned.note && <> {planned.note}</>}
            </p>
            <pre className="code trace-pre">{JSON.stringify(planned.plan, null, 2)}</pre>
          </>
        ) : (
          <p className="detail-text">Waiting for the Planner.</p>
        )}
      </>
    );
  if (id === 'preflight')
    return (
      <>
        <h3 className="stage-title">{manifest?.refused ? 'Preflight refused the plan' : 'Preflight checks the plan before any email is read'}</h3>
        {!manifest ? (
          <p className="detail-text">Waiting for a plan.</p>
        ) : manifest.refused ? (
          <p className="detail-text detail-bad">{manifest.refusal}</p>
        ) : manifest.actions.length === 0 ? (
          <p className="detail-text">Read only: this plan cannot take any action. No cloud calls from here on.</p>
        ) : (
          <ul className="detail-list">
            {manifest.actions.map((a) => (
              <li key={a.path}>
                <span className="mono">{a.action}</span>
                <span className={`detail-worst worst-${a.worst}`}>worst case {a.worst === 'block' ? 'blocked' : a.worst === 'ask' ? 'asks you' : 'allowed'}</span>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  if (id === 'reader')
    return (
      <>
        <h3 className="stage-title">The plan runs on this device</h3>
        {run ? (
          <>
            <p className="detail-text">
              {plural(rows.length, 'email')} checked, {plural(rows.reduce((n, r) => n + r.readerCalls.length, 0), 'Reader call')}
              {run.quarantined.length > 0 && `, ${run.quarantined.length} quarantined by the tripwire`}. The Reader saw only visible text; hidden text was removed first.
              {run.status === 'error' && <> Stopped: {run.error}</>}
              {run.status === 'needs_input' && <> Needs your input: {run.question}</>}
            </p>
            <ul className="detail-list">
              {rows.map((r) => (
                <li key={r.emailId}>
                  <span>{r.subject}</span>
                  <span className="mono detail-dim">{r.quarantined ? 'quarantined' : r.readerCalls.join(', ') || 'not read'}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="detail-text">Reading the inbox.</p>
        )}
      </>
    );
  if (id === 'evidence') {
    const dropped = rows.flatMap((r) => r.dropped.map((d) => ({ ...d, subject: r.subject })));
    return (
      <>
        <h3 className="stage-title">Every field must quote the email</h3>
        {!run ? (
          <p className="detail-text">Waiting for the Reader.</p>
        ) : dropped.length === 0 ? (
          <p className="detail-text">Every field the plan used appears in the visible text of its email.</p>
        ) : (
          <ul className="detail-list">
            {dropped.map((d, i) => (
              <li key={i}>
                <span>
                  <span className="mono">{d.field}</span> from {d.subject}
                </span>
                <span className="detail-dim">{d.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }
  const counts = run ? decisionCounts(run) : null;
  return (
    <>
      <h3 className="stage-title">The policy decides</h3>
      {!run || !counts ? (
        <p className="detail-text">Waiting for the run.</p>
      ) : run.proposals.length === 0 ? (
        <p className="detail-text">Nothing to decide: the result is below.</p>
      ) : (
        <div className="verdicts">
          <span className="verdict verdict-block">
            <strong>{counts.block}</strong> blocked
          </span>
          <span className="verdict verdict-ask">
            <strong>{counts.ask}</strong> waiting for you
          </span>
          <span className="verdict verdict-allow">
            <strong>{counts.allow}</strong> allowed
          </span>
        </div>
      )}
    </>
  );
}

/* Geometry for the conveyor's connectors. Columns: a lane-label column, then six stations. */
const LABEL = 8;
const COL = (100 - LABEL) / 6;
const cx = (k: number) => LABEL + (k - 0.5) * COL;
const ROW = 112;
const WALL = 46;
const NODE_PAD = 12;
const midCloud = ROW / 2;
const deviceTop = ROW + WALL + NODE_PAD;
const midDevice = ROW + WALL + ROW / 2;
const HEIGHT = ROW * 2 + WALL;

/**
 * The run as a conveyor. Cloud above the egress firewall, this device below
 * it; your words go up through one port, the plan comes down through another,
 * and everything after that stays on the device. Each station opens its detail.
 */
export function RunTrace({ outcome, world, go }: { outcome: TraceOutcome | null; world: World; go: (r: string) => void }) {
  const [picked, setPicked] = useState<StationId | null>(null);
  const run = outcome?.run;
  const rows = useMemo(() => (run ? gauntlet(run, world) : []), [run, world]);
  const stations = stationsOf(outcome, rows);
  const auto = [...stations].reverse().find((s) => s.state === 'busy' || s.state === 'done')?.id ?? 'words';
  const selected = picked ?? (outcome ? auto : 'words');
  const total = outcome ? Object.values(outcome.ms).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const finished = !!outcome && (!!run || !!outcome.manifest?.refused);
  const crossing = outcome?.crossing;
  const s = Object.fromEntries(stations.map((x) => [x.id, x])) as Record<StationId, Station>;
  const lit = (x: Station) => x.state === 'done' || x.state === 'busy';

  return (
    <section className={`conveyor-wrap ${outcome ? '' : 'is-idle'}`} aria-label="Run trace">
      <header className="trace-head">
        <span className="trace-name">{outcome ? 'Run trace' : 'What happens when you run a request'}</span>
        {outcome && <span className="trace-request">“{outcome.request}”</span>}
        {outcome && <span className="trace-total mono">{finished ? ms(total) : 'running'}</span>}
      </header>

      <div className="conveyor" style={{ '--label': `${LABEL}%`, '--row': `${ROW}px`, '--wall': `${WALL}px` } as CSSProperties}>
        <svg className="conveyor-lines" viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path className={`line ${lit(s.planner) ? 'lit' : ''} ${s.planner.state === 'busy' ? 'flowing' : ''}`} d={`M${cx(1)},${deviceTop} V${midCloud} H${cx(2) - COL / 2 + 1}`} />
          <path className={`line ${lit(s.preflight) ? 'lit' : ''} ${s.preflight.state === 'busy' ? 'flowing' : ''}`} d={`M${cx(2) + COL / 2 - 1},${midCloud} H${cx(3)} V${deviceTop}`} />
          <path className={`line ${lit(s.reader) ? 'lit' : ''} ${s.reader.state === 'busy' ? 'flowing' : ''}`} d={`M${cx(3)},${midDevice} H${cx(6)}`} />
        </svg>

        <span className="lane-label lane-label-cloud">Cloud</span>
        <span className="lane-label lane-label-device">This device</span>

        <div className={`trace-wall ${crossing && !crossing.emailFree ? 'trace-wall-bad' : ''}`}>
          <span className="trace-wall-name">Egress firewall</span>
          <span className="trace-wall-fact">
            {crossing
              ? crossing.emailFree
                ? 'No email in this request: rebuilt with an empty inbox, the SHA-256 is identical.'
                : 'This request changed when the inbox changed. Email reached the Planner.'
              : outcome
                ? 'Checking the request.'
                : 'Nothing derived from email may pass.'}
          </span>
          <span className="trace-port" style={{ left: `${cx(1)}%` }} aria-hidden="true" />
          <span className="trace-port" style={{ left: `${cx(3)}%` }} aria-hidden="true" />
        </div>
        <div className="trace-wall trace-wall-echo" aria-hidden="true">
          <span className="trace-wall-name">Egress firewall</span>
          <span className="trace-wall-fact">The plan comes back down. Nothing else does.</span>
        </div>

        {stations.map((x, k) => (
          <button
            key={x.id}
            type="button"
            className={`station station-${x.id} is-${x.state} ${selected === x.id ? 'is-selected' : ''}`}
            style={{ gridColumn: k + 2 } as CSSProperties}
            aria-pressed={selected === x.id}
            aria-controls="station-detail"
            onClick={() => setPicked(x.id)}
          >
            <span className="station-top">
              <span className={`station-lamp dot-${x.state === 'busy' ? 'busy' : x.state === 'done' ? x.lamp : 'grey'}`} aria-hidden="true" />
              <span className="station-name">{x.name}</span>
              <span className="station-ms mono">{x.state === 'done' ? ms(x.time) : x.state === 'skipped' ? 'skipped' : ''}</span>
            </span>
            <span className="station-value">{x.value}</span>
            <span className="station-lane">{x.lane === 'cloud' ? 'In the cloud' : 'On this device'}</span>
            <span className="station-caption">
              {x.caption}
            </span>
          </button>
        ))}
      </div>

      <div id="station-detail" className="station-detail" aria-live="polite">
        <Detail id={selected} outcome={outcome} rows={rows} />
      </div>

      {run && rows.length > 0 && (
        <div className="gauntlet-section">
          <h3 className="gauntlet-title">Every email the plan touched</h3>
          <Gauntlet rows={rows} go={go} />
        </div>
      )}
    </section>
  );
}
