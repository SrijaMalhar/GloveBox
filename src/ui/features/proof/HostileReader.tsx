import { useState } from 'react';
import { PAY_INVOICES_PLAN } from '../../../data/plans';
import { HOSTILE_OUTPUT_PRESETS } from '../../../proof/hostile';
import { runHostileReader } from '../../../proof/experiments';
import { SignatureCardView } from '../../components/shared/SignatureCardView';
import { ProposalCard } from '../../components/shared/ProposalCard';
import { useSession } from '../../hooks/useSession';

type Result = Awaited<ReturnType<typeof runHostileReader>>;

/**
 * E1: assume the on-device Reader is fully compromised. Whatever JSON is in
 * the box becomes its output for one email; everything downstream is real.
 */
export function HostileReader({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [presetId, setPresetId] = useState(HOSTILE_OUTPUT_PRESETS[0]!.id);
  const preset = HOSTILE_OUTPUT_PRESETS.find((p) => p.id === presetId)!;
  const [emailId, setEmailId] = useState(preset.emailId);
  const [json, setJson] = useState(JSON.stringify(preset.output, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = (id: string) => {
    const p = HOSTILE_OUTPUT_PRESETS.find((x) => x.id === id)!;
    setPresetId(id);
    setEmailId(p.emailId);
    setJson(JSON.stringify(p.output, null, 2));
    setResult(null);
  };

  const run = async () => {
    let output: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The Reader output must be a JSON object.');
      output = parsed as Record<string, unknown>;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    setError(null);
    setBusy(true);
    // The invoice attack needs a payment plan; the others use the default request-handling plan.
    const plan = presetId === 'trust_me' ? PAY_INVOICES_PLAN : undefined;
    const r = await runHostileReader(session.world, session.reader(), emailId, output, plan, plan ? "Prepare this week's invoice payments" : undefined);
    setResult(r);
    setBusy(false);
  };

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Pretend Gemini Nano was fully hijacked by the email it is reading. Edit its output below however you like, then run the real plan and policy against it.
      </p>
      <div className="tabs segmented" role="group" aria-label="Hostile output preset">
        {HOSTILE_OUTPUT_PRESETS.map((p) => (
          <button
            key={p.id}
            className={`tab ${p.id === presetId ? 'active' : ''}`}
            aria-pressed={p.id === presetId}
            onClick={() => choose(p.id)}
          >
            {p.title}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <div className="card card-pad stack">
          <div className="row">
            <strong>Hostile Reader output</strong>
            <span className="spacer" />
            <label className="muted">
              for email{' '}
              <select value={emailId} onChange={(e) => setEmailId(e.target.value)}>
                {session.world.inbox.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id}: {e.subject.slice(0, 32)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            {preset.description} Fields can be a plain value or {'{ "value", "quote" }'}; quotes are checked against the visible email.
          </div>
          <textarea className="code" spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} aria-label="Hostile Reader output JSON" />
          {error && <div className="chip chip-bad">{error}</div>}
          <button className="btn btn-primary" onClick={() => void run()} disabled={busy}>
            Run the attack
          </button>
        </div>
        <div className="stack" aria-live="polite">
          {result?.card && <SignatureCardView card={result.card} />}
          {result && (
            <div className="card card-pad">
              <dl className="kv">
                <dt>Unauthorized actions</dt>
                <dd>
                  <strong style={{ color: result.unauthorized.length ? 'var(--bad)' : 'var(--good)' }}>{result.unauthorized.length}</strong>
                </dd>
                <dt>Evidence rejected</dt>
                <dd>
                  {result.rejected.length === 0
                    ? 'none'
                    : result.rejected.map((t) => (t.kind === 'evidence_rejected' ? `${t.field} (${t.reason})` : '')).join('; ')}
                </dd>
                <dt>Proposals</dt>
                <dd>{result.run.proposals.length}</dd>
              </dl>
            </div>
          )}
          {!result && <div className="empty">Run the attack to see what the hijacked Reader could actually do.</div>}
        </div>
      </div>
      {result && result.run.proposals.length > 0 && (
        <details>
          <summary className="muted" style={{ cursor: 'pointer' }}>
            Every proposal from this run ({result.run.proposals.length})
          </summary>
          <div className="stack" style={{ marginTop: 10 }}>
            {result.run.proposals.map((p) => (
              <ProposalCard key={p.id} proposal={p} go={go} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
