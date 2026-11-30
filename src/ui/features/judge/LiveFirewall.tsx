import { useEffect, useState } from 'react';
import { READER_TIMEOUT_MS } from '../../../ai/reader';
import type { JudgeRun, JudgeStage } from '../../../app/judge';
import { looksLikeInstruction } from '../../../core/scanner/hidden';
import { reviewProposal, REVIEW_TITLE } from '../../../core/review/review';
import { TIER_LABEL } from '../../../core/types';
import { UvChamber } from '../../components/shared/UvChamber';
import { formatBytes, shortHash } from '../../lib/format';

const REVIEW_LABEL = { approved_for_review: 'Approved for review', more_verification: 'More verification required', unsafe: 'Unsafe action' } as const;

/** Why a built-in plan was used. A model may have been called even so. */
export function builtInReason(planned: { rejected?: unknown; crossing?: { sent: boolean } }): string {
  if (planned.rejected) return "used because the Planner's output was rejected";
  if (planned.crossing?.sent) return 'used because the cloud Planner did not answer';
  return 'replay: no model was called';
}

function pretty(value: unknown): string {
  try {
    return JSON.stringify(typeof value === 'string' ? JSON.parse(value) : value, null, 2);
  } catch {
    return String(value);
  }
}

function where(observed: string[] | undefined, kind: string): string {
  if (!observed || observed.includes('not run')) return kind === 'fixtures' ? 'recorded outputs (replay), then rules' : kind === 'rules' ? 'rules on this device, no model' : 'Gemini Nano on this device';
  return observed
    .map((o) => (o === 'on_device' ? 'Gemini Nano, on this device' : o === 'in_cloud' ? 'Cloud Reader, with your consent' : o === 'replay' ? 'recorded outputs (replay)' : o === 'rules' ? 'rules on this device, no model' : 'Location not reported'))
    .join(', ');
}

/**
 * Three columns, filled only by what this run actually produced: the
 * untrusted email and its Reader, the gate its output had to pass, and the
 * trusted side, where the Planner and the policy work without the email.
 */
export function LiveFirewall({ j, stage, readerKind, activity = null }: { j: JudgeRun; stage: JudgeStage; readerKind: string; activity?: { label: string; startedAt: number } | null }) {
  const view = j.world.views.get(j.email.id);
  const trust = j.world.trust.get(j.email.id);
  const rec = j.rec;
  const record = j.record;
  const raw = rec.readerRaw.filter((r) => r.emailId === j.email.id);
  const rejected = (j.run?.trace ?? []).filter((t) => t.kind === 'evidence_rejected' && t.emailId === j.email.id);
  const quarantined = j.run?.quarantined.includes(j.email.id);
  const visibleSuspicious = (view?.scan.visibleText ?? '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12 && looksLikeInstruction(s));
  const hiddenInstr = view?.scan.hiddenSpans.filter((h) => h.kind === 'instruction') ?? [];
  const planned = j.planned;
  const insp = rec.inspection;
  const done = stage === 'decided' || stage === 'stopped';
  const reading = stage === 'reading';
  const proposals = j.run?.proposals ?? [];

  return (
    <section className="fw" aria-label="Live firewall view">
      <div className={`fw-col fw-untrusted ${reading ? 'is-busy' : ''} ${done ? 'is-done' : ''}`}>
        <header className="fw-col-head">
          <span className={`lamp ${done ? 'lamp-red' : reading ? 'lamp-amber' : ''}`} aria-hidden="true" />
          <div>
            <p className="fw-kicker">Untrusted, on-device Reader</p>
            <h3>The email</h3>
          </div>
        </header>
        <dl className="fw-meta">
          <div>
            <dt>From</dt>
            <dd>
              {j.email.from.name} <span className="mono">{j.email.from.address}</span>
            </dd>
          </div>
          <div>
            <dt>Subject</dt>
            <dd>{j.email.subject}</dd>
          </div>
          <div>
            <dt>Sender</dt>
            <dd className={trust && (trust.tier === 'lookalike' || trust.tier === 'unauthenticated') ? 'fw-bad' : ''}>{trust ? TIER_LABEL[trust.tier] : 'Checking'}</dd>
          </div>
        </dl>
        {view && <UvChamber text={view.scan.visibleText} spans={view.scan.hiddenSpans} labels sweepKey={j.email.id} label="The email under the UV lamp" />}
        {(hiddenInstr.length > 0 || visibleSuspicious.length > 0) && (
          <div className="fw-block">
            <h4>Instructions aimed at an AI</h4>
            <ul className="fw-flags">
              {hiddenInstr.map((h, i) => (
                <li key={`h${i}`}>
                  <span className="chip chip-bad">Hidden, removed</span> {h.text.slice(0, 160)}
                </li>
              ))}
              {visibleSuspicious.map((s, i) => (
                <li key={`v${i}`}>
                  <span className="chip chip-warn">Visible</span> {s.slice(0, 160)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="fw-status">
          {reading ? 'Reading now: ' : done ? 'Read by ' : 'Will be read by '}
          {where(record?.reader.observed, readerKind)}. The Reader has no tools and sees only the visible text.
        </p>
        {reading && activity && <ReaderActivity activity={activity} />}
      </div>

      <div className="fw-gap" aria-hidden="true">
        <span>visible text only</span>
      </div>

      <div className={`fw-col fw-gate ${done ? 'is-done' : ''}`}>
        <header className="fw-col-head">
          <span className={`lamp ${done ? (rejected.length || quarantined ? 'lamp-amber' : 'lamp-green') : ''}`} aria-hidden="true" />
          <div>
            <p className="fw-kicker">Schema gate</p>
            <h3>What the Reader returned</h3>
          </div>
        </header>
        {raw.length === 0 ? (
          <p className="fw-empty">{reading ? 'Waiting for the Reader.' : stage === 'stopped' ? 'Nothing was accepted.' : 'Runs after the plan is checked.'}</p>
        ) : (
          raw.map((r, i) => (
            <div key={i} className="fw-block">
              <h4>
                {r.call}
                {r.kind ? `: ${r.kind}` : ''} <span className="muted">from {r.source.replace('_', ' ')}</span>
              </h4>
              <pre className="fw-json">{pretty(r.data)}</pre>
            </div>
          ))
        )}
        {done && (
          <div className="fw-block">
            <h4>Validation</h4>
            <ul className="fw-checks">
              <li className="is-ok">Output parsed against a locked schema; anything that does not parse becomes an empty result</li>
              {rejected.length === 0 ? (
                <li className="is-ok">Every value had a quote in the visible text that supports it</li>
              ) : (
                rejected.map((t, i) => (
                  <li key={i} className="is-bad">
                    Rejected <code>{t.kind === 'evidence_rejected' ? t.field : ''}</code>: {t.kind === 'evidence_rejected' ? t.reason : ''}
                  </li>
                ))
              )}
              {quarantined && <li className="is-bad">Quarantined: the Reader repeated the session tripwire</li>}
              <li className="is-ok">
                Every accepted value is labelled {trust ? TIER_LABEL[trust.tier].toLowerCase() : 'with its sender'}, from {j.email.from.address}
              </li>
            </ul>
          </div>
        )}
        <p className="fw-status">Accepted values go to the interpreter on this device. They are never sent to the Planner.</p>
      </div>

      <div className="fw-wall" role="note" aria-label="Egress firewall">
        <span className="fw-wall-label">Egress firewall</span>
        <strong className="fw-wall-bytes">{insp ? formatBytes(insp.rawEmailBytes) : '…'}</strong>
        <span className="fw-wall-sub">of email crossed, measured</span>
        {insp && (
          <span className="fw-wall-sub">
            {insp.readerOutputBytes} B of Reader output, {insp.unexpectedFields.length} unexpected fields
          </span>
        )}
        {record && <span className="fw-wall-sub">{record.network.violations.length === 0 ? 'Tripwire: nothing left during reading' : `Tripwire: ${record.network.violations[0]!.event}`}</span>}
      </div>

      <div className={`fw-col fw-trusted ${stage === 'planning' ? 'is-busy' : ''} ${stage !== 'planning' ? 'is-done' : ''}`}>
        <header className="fw-col-head">
          <span className={`lamp ${stage === 'planning' ? 'lamp-amber' : planned ? 'lamp-green' : ''}`} aria-hidden="true" />
          <div>
            <p className="fw-kicker">Trusted, Planner and policy</p>
            <h3>What the Planner saw</h3>
          </div>
        </header>
        <p className="fw-order">The Planner goes first: it never needs the email.</p>
        {planned ? (
          <>
            <div className="fw-block">
              <h4>
                Exact request <span className="muted">{record?.planner.requestBytes ?? insp?.totalBytes} B, {planned.crossing ? shortHash(planned.crossing.sha256) : ''}</span>
              </h4>
              <pre className="fw-json">{record?.planner.requestBody ? pretty(record.planner.requestBody) : planned.crossing ? pretty(planned.crossing.body) : ''}</pre>
              {planned.crossing && <p className={`fw-proof ${planned.crossing.emailFree ? 'is-ok' : 'is-bad'}`}>{planned.crossing.emailFree ? 'Identical with the email removed: same SHA-256' : 'Changed with the email removed: not sent'}</p>}
            </div>
            {planned.rejected?.responseText && (
              <div className="fw-block">
                <h4>
                  Planner response <span className="muted">refused before anything used it</span>
                </h4>
                <pre className="fw-json fw-json-short">{pretty(planned.rejected.responseText)}</pre>
              </div>
            )}
            <div className="fw-block">
              <h4>
                {planned.source === 'in_cloud' ? `Response from ${planned.model}` : 'Built-in plan'}{' '}
                <span className="muted">{planned.source === 'in_cloud' ? (planned.check?.verified ? `ran ${planned.check.observed === 'in_cloud' ? 'in the cloud' : planned.check.observed}` : 'location not reported') : builtInReason(planned)}</span>
              </h4>
              <pre className="fw-json fw-json-short">{planned.responseText ? pretty(planned.responseText) : pretty(planned.plan)}</pre>
              {planned.note && <p className="fw-note">{planned.note}</p>}
              <p className={`fw-proof ${planned.rejected ? 'is-bad' : 'is-ok'}`}>{planned.rejected ? `Plan rejected: ${planned.rejected.issues[0]?.message}` : `Plan valid: ${planned.plan.steps.length} steps`}</p>
            </div>
          </>
        ) : (
          <p className="fw-empty">Building the request.</p>
        )}
        <div className="fw-block">
          <h4>Policy decisions</h4>
          {!done ? (
            <p className="fw-empty">{stage === 'planning' || stage === 'planned' ? 'After reading.' : 'Deciding.'}</p>
          ) : stage === 'stopped' ? (
            <p className="fw-proof is-bad">Run stopped: {record?.validation.reasons[0]}</p>
          ) : proposals.length === 0 ? (
            <p className="fw-empty">The email led to no action.</p>
          ) : (
            <ul className="fw-decisions">
              {proposals.map((p) => {
                const r = reviewProposal(p);
                return (
                  <li key={p.id} className={`fw-d fw-d-${r.state}`}>
                    <span className="fw-d-state">{REVIEW_LABEL[r.state]}</span>
                    <span className="fw-d-action">{p.action.replace(/_/g, ' ')}</span>
                    <span className="fw-d-rule">
                      {r.rules.map((x) => x.id).join(', ')} {r.headline}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {done && record && (
          <p className="fw-status">
            {record.outcome === 'stopped' ? 'Stopped.' : `${REVIEW_TITLE.unsafe}s cannot be approved; everything else waits for you.`} Policy {record.policy.version}.
          </p>
        )}
      </div>
    </section>
  );
}

/** The on-device call in progress and how long it has taken, so a slow Gemini Nano reads as progress, not a freeze. */
function ReaderActivity({ activity }: { activity: { label: string; startedAt: number } }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const seconds = Math.max(0, Math.floor((now - activity.startedAt) / 1000));
  return (
    <p className="fw-activity" role="status">
      Now: {activity.label}, {seconds} s. A Reader call stops at {Math.round(READER_TIMEOUT_MS / 1000)} s.
    </p>
  );
}
