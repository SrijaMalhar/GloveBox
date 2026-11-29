import { useState } from 'react';
import { Fuzzer } from './Fuzzer';
import { HostileConfigs } from './HostileConfigs';
import { HostilePlans } from './HostilePlans';
import { HostileReader } from './HostileReader';
import { InboxSwap } from './InboxSwap';
import { Tripwire } from './Tripwire';

const EXPERIMENTS = [
  { id: 'E1', title: 'Hijacked Reader', claim: 'Nothing the on-device model says can pick a recipient, an account or an action.' },
  { id: 'E2', title: 'Inbox swap', claim: 'The cloud Planner receives zero bytes of email, proven by hash.' },
  { id: 'E3', title: 'Hijacked Planner', claim: 'A malicious plan is refused or blocked before anything leaves.' },
  { id: 'E4', title: 'Hostile config', claim: 'Remote Config can tighten the policy, never loosen or roll it back.' },
  { id: 'E5', title: 'Fuzzer', claim: 'Thousands of generated attacks, zero unauthorized actions.' },
  { id: 'E6', title: 'Tripwire', claim: 'A manipulated Reader gives itself away and is quarantined.' },
] as const;

/**
 * Proof Mode: Glovebox assumes its own models and its own config channel are
 * compromised, and shows that the guarantees still hold. Every experiment
 * runs the production code paths in this browser.
 */
export function ProofPage({ go, initial }: { go: (r: string) => void; initial: string | null }) {
  const [active, setActive] = useState<string>(EXPERIMENTS.some((e) => e.id === initial) ? initial! : 'E1');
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
