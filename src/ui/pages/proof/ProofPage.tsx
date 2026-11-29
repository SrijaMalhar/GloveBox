import { useEffect, useState } from 'react';
import { EXPERIMENTS } from './experiments';
import { Fuzzer } from './Fuzzer';
import { HostileConfigs } from './HostileConfigs';
import { HostilePlans } from './HostilePlans';
import { HostileReader } from './HostileReader';
import { InboxSwap } from './InboxSwap';
import { Tripwire } from './Tripwire';

/**
 * Proof Mode: Glovebox assumes its own models and its own config channel are
 * compromised, and shows that the guarantees still hold. Every experiment
 * runs the production code paths in this browser.
 */
export function ProofPage({ go, initial }: { go: (r: string) => void; initial: string | null }) {
  const [active, setActive] = useState<string>(EXPERIMENTS.some((e) => e.id === initial) ? initial! : 'E1');
  // The command palette can open another experiment while this page is showing.
  useEffect(() => {
    if (initial && EXPERIMENTS.some((e) => e.id === initial)) setActive(initial);
  }, [initial]);
  const current = EXPERIMENTS.find((e) => e.id === active)!;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Proof Mode</h1>
          <p>
            Most AI security demos show the model refusing an attack. Glovebox assumes the models lose. Each experiment below hands an attacker one of the
            components, then shows what they could actually do with it.
          </p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {EXPERIMENTS.map((e) => (
          <button
            key={e.id}
            role="tab"
            aria-selected={e.id === active}
            className={`tab ${e.id === active ? 'active' : ''}`}
            onClick={() => {
              setActive(e.id);
              go(`proof/${e.id}`);
            }}
          >
            <span className="tab-id">{e.id}</span>
            {e.title}
          </button>
        ))}
      </div>
      <div className="card card-pad" style={{ marginBottom: 16, background: 'var(--accent-soft)', borderColor: '#cfdaf6' }}>
        <strong>Claim:</strong> {current.claim}
      </div>
      {active === 'E1' && <HostileReader go={go} />}
      {active === 'E2' && <InboxSwap />}
      {active === 'E3' && <HostilePlans go={go} />}
      {active === 'E4' && <HostileConfigs />}
      {active === 'E5' && <Fuzzer />}
      {active === 'E6' && <Tripwire />}
    </>
  );
}
