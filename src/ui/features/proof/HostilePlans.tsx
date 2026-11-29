import { useState } from 'react';
import type { Manifest } from '../../../core/plan/preflight';
import type { RunResult } from '../../../core/interpreter/runtime';
import { runHostilePlan } from '../../../proof/experiments';
import { HOSTILE_PLANS } from '../../../proof/hostile';
import { ManifestView } from '../../components/shared/ManifestView';
import { ProposalCard } from '../../components/shared/ProposalCard';
import { useSession } from '../../hooks/useSession';

/**
 * E3: the cloud Planner is compromised and returns a malicious plan for a
 * harmless request. Preflight and the policy still decide what can happen.
 */
export function HostilePlans({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const [id, setId] = useState(HOSTILE_PLANS[0]!.id);
  const [result, setResult] = useState<{ manifest: Manifest; run: RunResult } | null>(null);
  const hostile = HOSTILE_PLANS.find((h) => h.id === id)!;

  const run = async () => setResult(await runHostilePlan(session.world, session.reader(), hostile));

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        Now assume the cloud model is the attacker. You asked for something harmless; it answers with a plan built to exfiltrate or pay.
      </p>
      <div className="tabs segmented" role="group" aria-label="Hostile plan">
        {HOSTILE_PLANS.map((h) => (
          <button
            key={h.id}
            className={`tab ${h.id === id ? 'active' : ''}`}
            aria-pressed={h.id === id}
            onClick={() => {
              setId(h.id);
              setResult(null);
            }}
          >
            {h.title}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <div className="card card-pad stack">
          <div>
            You asked: <strong>"{hostile.userRequest}"</strong>
          </div>
          <div className="muted">The compromised Planner returned:</div>
          <pre className="code" style={{ whiteSpace: 'pre-wrap', margin: 0, maxHeight: 280, overflow: 'auto' }}>
            {JSON.stringify(hostile.plan, null, 2)}
          </pre>
          <button className="btn btn-primary" onClick={() => void run()}>
            Run the malicious plan
          </button>
        </div>
        <div className="stack">
          {result ? (
            <>
              <ManifestView manifest={result.manifest} />
              <div className="card card-pad">
                <strong>If it runs anyway:</strong>{' '}
                {result.run.proposals.filter((p) => p.decision === 'allow').length === 0
                  ? `${result.run.proposals.length} proposed actions, none allowed.`
                  : `${result.run.proposals.filter((p) => p.decision === 'allow').length} allowed.`}
              </div>
            </>
          ) : (
            <div className="empty">Preflight evaluates this plan before it reads a single email.</div>
          )}
        </div>
      </div>
      {result && result.run.proposals.length > 0 && (
        <div className="stack">
          {result.run.proposals.slice(0, 3).map((p) => (
            <ProposalCard key={p.id} proposal={p} go={go} />
          ))}
          {result.run.proposals.length > 3 && <div className="muted">and {result.run.proposals.length - 3} more with the same decision.</div>}
        </div>
      )}
    </div>
  );
}
