import { useEffect, useRef, useState } from 'react';
import { PARTS, type Part, type PartId } from './parts';
import './architecture.css';

const TOUR = PARTS.filter((p) => p.primary).map((p) => p.id);
const STEP_MS = 6000;

function Node({ part, selected, onPick, className = '' }: { part: Part; selected: boolean; onPick: (id: PartId) => void; className?: string }) {
  return (
    <button type="button" className={`arch-node arch-${part.id} ${part.primary ? '' : 'arch-support'} ${selected ? 'is-on' : ''} ${className}`} aria-pressed={selected} aria-controls="arch-detail" onClick={() => onPick(part.id)}>
      <span className="arch-node-name">{part.name}</span>
      <span className="arch-node-tag">{part.tagline}</span>
    </button>
  );
}

/**
 * The architecture, clickable. Two places and one wall: the cloud plans, the
 * device reads and decides. Each part says what it does, what it can and
 * cannot touch, how that is enforced and where it is proven.
 */
export function ArchitecturePage({ go, initial = null }: { go: (r: string) => void; initial?: string | null }) {
  const [selected, setSelected] = useState<PartId>((PARTS.find((p) => p.id === initial)?.id ?? 'planner') as PartId);
  const [touring, setTouring] = useState(false);
  const [stepStart, setStepStart] = useState(0);
  const timer = useRef(0);
  const part = PARTS.find((p) => p.id === selected)!;
  const byId = (id: PartId) => PARTS.find((p) => p.id === id)!;

  useEffect(() => {
    document.title = 'Architecture | Glovebox';
  }, []);

  useEffect(() => {
    if (!touring) return;
    timer.current = window.setTimeout(() => {
      const next = TOUR.indexOf(selected) + 1;
      if (next >= TOUR.length) {
        setTouring(false);
        return;
      }
      setSelected(TOUR[next]!);
      setStepStart(Date.now());
    }, STEP_MS);
    return () => window.clearTimeout(timer.current);
  }, [touring, selected, stepStart]);

  const pick = (id: PartId) => {
    setTouring(false);
    setSelected(id);
  };

  const startTour = () => {
    setSelected(TOUR[0]!);
    setStepStart(Date.now());
    setTouring(true);
  };

  return (
    <div className="arch">
      <header className="page-head arch-head">
        <div>
          <h1>Architecture</h1>
          <p>Two places and one wall. The cloud plans from your words; this device reads your mail and decides. Click any part to see what it can and cannot touch.</p>
        </div>
        <button type="button" className={`btn ${touring ? '' : 'btn-primary'}`} onClick={() => (touring ? setTouring(false) : startTour())}>
          {touring ? 'Stop the tour' : 'Take the 30-second tour'}
        </button>
      </header>

      <div className="arch-grid">
        <div className="arch-map" role="group" aria-label="Parts of Glovebox">
          <div className="arch-lane arch-cloud">
            <span className="arch-lane-name">In the cloud</span>
            <div className="arch-row">
              <Node part={byId('planner')} selected={selected === 'planner'} onPick={pick} />
              <Node part={byId('firebase')} selected={selected === 'firebase'} onPick={pick} />
            </div>
          </div>

          <button type="button" className={`arch-wall ${selected === 'firewall' ? 'is-on' : ''}`} aria-pressed={selected === 'firewall'} aria-controls="arch-detail" onClick={() => pick('firewall')}>
            <span className="arch-wall-name">Egress firewall</span>
            <span className="arch-wall-fact">your words go up, a plan comes down, no email crosses</span>
          </button>

          <div className="arch-lane arch-device">
            <span className="arch-lane-name">On this device</span>
            <div className="arch-flow">
              <Node part={byId('scanner')} selected={selected === 'scanner'} onPick={pick} />
              <Node part={byId('reader')} selected={selected === 'reader'} onPick={pick} />
              <Node part={byId('policy')} selected={selected === 'policy'} onPick={pick} />
              <Node part={byId('actions')} selected={selected === 'actions'} onPick={pick} />
            </div>
            <p className="arch-you">You approve anything that needs a person. Nothing else runs.</p>
          </div>
        </div>

        <section id="arch-detail" className="arch-detail" aria-live="polite">
          {touring && (
            <div className="arch-progress" aria-hidden="true">
              <span key={`${selected}-${stepStart}`} style={{ animationDuration: `${STEP_MS}ms` }} />
            </div>
          )}
          <span className="arch-where">{part.where === 'cloud' ? 'In the cloud' : part.where === 'device' ? 'On this device' : 'Between the two'}</span>
          <h2>{part.name}</h2>
          <p className="arch-does">{part.does}</p>
          <div className="arch-access">
            <div>
              <h3>Can access</h3>
              <ul className="arch-can">
                {part.canAccess.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Cannot access</h3>
              <ul className="arch-cannot">
                {part.cannotAccess.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
          <h3>Security restrictions</h3>
          <ul className="arch-rules">
            {part.restrictions.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <div className="arch-refs">
            <div>
              <h3>Enforced in</h3>
              <ul className="arch-code">
                {part.code.map((c) => (
                  <li key={c} className="mono">
                    {c}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>See it happen</h3>
              <ul className="arch-proof">
                {part.proof.map((p) => (
                  <li key={p.route}>
                    <a
                      href={`#/${p.route}`}
                      onClick={(e) => {
                        e.preventDefault();
                        go(p.route);
                      }}
                    >
                      {p.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
