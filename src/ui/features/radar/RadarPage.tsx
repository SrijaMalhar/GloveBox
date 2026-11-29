import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { registrableDomain } from '../../../core/provenance/domains';
import { findLookalike, type LookalikeMatch } from '../../../core/provenance/lookalike';
import { permutations, TECHNIQUE_HINT, TECHNIQUE_LABEL, type Permutation, type Technique } from '../../../core/provenance/permute';
import { CONTACTS } from '../../../data/people';
import { useToast } from '../../app/providers/ToastProvider';
import { diffMarks } from '../../lib/diff';
import './radar.css';

interface Blip extends Permutation {
  match: LookalikeMatch | null;
  /** Dot radius, smaller in crowded cells. */
  dot: number;
  x: number;
  y: number;
  /** 0 to 1: where the sweep is when it reaches this blip. */
  turn: number;
}

const ORDER: Technique[] = [
  'homoglyph',
  'look_alike_letters',
  'transposition',
  'omission',
  'repetition',
  'vowel_swap',
  'neighbour_key',
  'hyphenation',
  'combo_word',
  'suffix_swap',
  'subdomain',
];

const SIZE = 560;
const C = SIZE / 2;
const R = 236;
/** Rings by how far the lookalike is from the real name, as a fraction of R. */
const RINGS: Array<{ from: number; to: number; label: string }> = [
  { from: 0.18, to: 0.38, label: 'Identical' },
  { from: 0.4, to: 0.59, label: '1 edit' },
  { from: 0.61, to: 0.79, label: '2 edits' },
  { from: 0.81, to: 0.98, label: 'Further' },
];
/** An empty wedge at the top carries the ring labels, like the axis of a chart. */
const GAP = 0.46;
const SECTOR = (Math.PI * 2 - GAP) / 11;
const sectorStart = (i: number) => -Math.PI / 2 + GAP / 2 + i * SECTOR;
const ringOf = (d: number) => RINGS[Math.min(d, 3)]!;

const DEFAULT_DOMAIN = 'acmesupplies.example';
const CONTACT_DOMAINS = [...new Set(CONTACTS.map((c) => registrableDomain(c.address.split('@')[1] ?? '')))].filter((d) => d !== 'gmail.com');

function layout(target: string): Blip[] {
  const perms = permutations(target);
  const cells = new Map<string, Permutation[]>();
  for (const p of perms) {
    const key = `${p.technique}:${Math.min(p.visualDistance, 3)}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  const blips: Blip[] = [];
  for (const [key, list] of cells) {
    const [tech, ring] = key.split(':') as [Technique, string];
    const s = ORDER.indexOf(tech);
    const a0 = sectorStart(s) + SECTOR * 0.1;
    const span = SECTOR * 0.8;
    const band = ringOf(Number(ring));
    const rin = R * band.from;
    const rout = R * band.to;
    const n = list.length;
    // Dots shrink in crowded cells so every one stays visible.
    const dot = Math.max(2.6, Math.min(4.6, Math.sqrt((0.5 * span * (rout * rout - rin * rin)) / n / Math.PI) * 0.72));
    list.forEach((p, i) => {
      // Area-even spread: a sunflower pattern clipped to the cell.
      const along = n === 1 ? 0.5 : ((i * 0.618034) % 1) * 0.92 + 0.04;
      const depth = n === 1 ? 0.5 : (i + 0.5) / n;
      const angle = a0 + span * along;
      const r = Math.sqrt(rin * rin + depth * (rout * rout - rin * rin));
      blips.push({
        ...p,
        match: findLookalike(p.domain, [target]),
        dot,
        x: C + Math.cos(angle) * r,
        y: C + Math.sin(angle) * r,
        turn: (((angle + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2),
      });
    });
  }
  return blips;
}

function labelPoint(i: number, radius: number) {
  const angle = sectorStart(i) + SECTOR / 2;
  return { x: C + Math.cos(angle) * radius, y: C + Math.sin(angle) * radius, cos: Math.cos(angle) };
}



function normalise(input: string): string {
  const host = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^.*@/, '').split(/[/?#:]/)[0] ?? '';
  return registrableDomain(host);
}

/** The Lookalike Radar: what an attacker would register to pass as a domain you trust. */
export function RadarPage({ initial }: { initial: string | null }) {
  const toast = useToast();
  const start = normalise(initial ?? '') || DEFAULT_DOMAIN;
  const [domain, setDomain] = useState(start);
  const [draft, setDraft] = useState(start);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const blips = useMemo(() => layout(domain), [domain]);

  useEffect(() => {
    document.title = 'Lookalike Radar | Glovebox';
  }, []);

  useEffect(() => {
    // Start on the most convincing fake.
    setSelected(blips.find((b) => b.technique === 'homoglyph' && b.match)?.domain ?? blips[0]?.domain ?? null);
  }, [blips]);

  const pick = (d: string) => {
    const n = normalise(d);
    if (!n || !n.includes('.')) {
      toast({ title: 'Enter a domain such as yourbank.com', tone: 'error' });
      return;
    }
    setDomain(n);
    setDraft(n);
    window.history.replaceState(null, '', `#/radar/${n}`);
  };

  const caught = blips.filter((b) => b.match).length;
  const current = blips.find((b) => b.domain === selected) ?? null;
  const name = domain.split('.')[0] ?? domain;
  const rows = blips.filter((b) => filter === 'all' || !b.match);
  const byTech = ORDER.map((t) => {
    const of = blips.filter((b) => b.technique === t);
    return { t, total: of.length, caught: of.filter((b) => b.match).length };
  }).filter((x) => x.total > 0);

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(blips.map((b) => b.ascii).join('\n'));
      toast({ title: `Copied ${blips.length} domains`, detail: 'One per line, in the form mail servers use. Paste into a blocklist or a domain watch.', tone: 'success' });
    } catch {
      toast({ title: 'Could not reach the clipboard', tone: 'error' });
    }
  };

  return (
    <div className="radar-page">
      <header className="page-head">
        <div>
          <h1>Lookalike Radar</h1>
          <p>Enter a domain you trust. Radar builds the addresses an attacker could register to pass as it, then runs each one through Glovebox’s lookalike check.</p>
        </div>
      </header>

      <form
        className="radar-controls"
        onSubmit={(e) => {
          e.preventDefault();
          pick(draft);
        }}
      >
        <label className="radar-input">
          <span className="sr-only">Domain</span>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} autoCapitalize="none" autoComplete="off" placeholder="yourbank.com" />
          <button type="submit" className="btn btn-primary">
            Scan
          </button>
        </label>
        <div className="radar-presets" role="group" aria-label="Your contacts">
          <span className="muted">Your contacts</span>
          {CONTACT_DOMAINS.map((d) => (
            <button key={d} type="button" className={`suggestion ${d === domain ? 'is-on' : ''}`} aria-pressed={d === domain} onClick={() => pick(d)}>
              {d}
            </button>
          ))}
        </div>
      </form>

      <div className="radar-grid">
        <figure className="radar-scope">
          <svg key={domain} viewBox={`0 0 ${SIZE} ${SIZE}`} className="radar-svg" role="img" aria-label={`${blips.length} lookalikes of ${domain}; ${caught} flagged by name.`}>
            <defs>
              <radialGradient id="radar-bg" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#1c2a4a" />
                <stop offset="100%" stopColor="#0d1526" />
              </radialGradient>
              <linearGradient id="radar-sweep" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(111,149,255,0)" />
                <stop offset="100%" stopColor="rgba(111,149,255,0.35)" />
              </linearGradient>
            </defs>
            <circle cx={C} cy={C} r={R + 18} fill="url(#radar-bg)" />
            {RINGS.map((ring) => (
              <circle key={ring.label} cx={C} cy={C} r={R * ring.to} className="radar-ring" />
            ))}
            {[...ORDER.map((_, i) => sectorStart(i)), sectorStart(ORDER.length)].map((a, i) => (
              <line key={i} x1={C + Math.cos(a) * R * 0.18} y1={C + Math.sin(a) * R * 0.18} x2={C + Math.cos(a) * (R + 18)} y2={C + Math.sin(a) * (R + 18)} className="radar-spoke" />
            ))}
            <g className="radar-sweep-arm" aria-hidden="true">
              <path d={`M${C},${C} L${C + R + 18},${C} A${R + 18},${R + 18} 0 0,0 ${C + Math.cos(-0.5) * (R + 18)},${C + Math.sin(-0.5) * (R + 18)} Z`} fill="url(#radar-sweep)" />
            </g>
            {blips.map((b) => (
              <circle
                key={b.domain}
                cx={b.x}
                cy={b.y}
                r={b.domain === selected ? 7.5 : b.dot}
                className={`blip ${b.match ? 'blip-caught' : 'blip-missed'} ${b.domain === selected ? 'blip-on' : ''}`}
                style={{ '--turn': b.turn } as CSSProperties}
                onPointerEnter={() => setSelected(b.domain)}
                onClick={() => setSelected(b.domain)}
              >
                <title>{b.domain}</title>
              </circle>
            ))}
            <circle cx={C} cy={C} r={R * 0.16} className="radar-core" />
          </svg>
          <figcaption className="radar-sectors">
            <span className="radar-core-label" title={domain}>
              {name.length > 12 ? `${name.slice(0, 11)}…` : name}
            </span>
            {RINGS.map((ring) => (
              <span key={ring.label} className="radar-ring-label" style={{ top: `${((C - R * ((ring.from + ring.to) / 2)) / SIZE) * 100}%` }}>
                {ring.label}
              </span>
            ))}
            {ORDER.map((t, i) => {
              const p = labelPoint(i, R + 30);
              const side = p.cos > 0.25 ? 'radar-sector-r' : p.cos < -0.25 ? 'radar-sector-l' : 'radar-sector-c';
              return (
                <span key={t} className={`radar-sector ${side}`} style={{ left: `${(p.x / SIZE) * 100}%`, top: `${(p.y / SIZE) * 100}%` } as CSSProperties}>
                  {TECHNIQUE_LABEL[t]}
                </span>
              );
            })}
          </figcaption>
        </figure>

        <div className="radar-side">
          <section className="radar-tally" aria-label="Summary">
            <div>
              <strong>{blips.length}</strong>
              <span>lookalikes built</span>
            </div>
            <div>
              <strong className="tally-caught">{caught}</strong>
              <span>flagged by name</span>
            </div>
            <div>
              <strong className="tally-missed">{blips.length - caught}</strong>
              <span>not flagged, still untrusted</span>
            </div>
          </section>

          {current && (
            <section className="radar-detail" aria-live="polite">
              <div className="radar-from">
                <span className="radar-from-label">How it arrives</span>
                <div className="radar-from-line">
                  <span className="radar-from-name">Billing</span> <span className="radar-from-addr">billing@{current.domain}</span>
                </div>
                <div className="radar-from-line radar-from-real">
                  <span className="radar-from-name">Billing</span> <span className="radar-from-addr">billing@{domain}</span>
                  <span className="radar-from-tag">the real one</span>
                </div>
              </div>
              <dl className="radar-facts">
                <div>
                  <dt>What changed</dt>
                  <dd className="mono radar-diff">
                    {diffMarks(current.domain, domain).map((c, i) =>
                      c.changed ? (
                        <mark key={i}>{c.ch}</mark>
                      ) : (
                        <span key={i}>{c.ch}</span>
                      ),
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Technique</dt>
                  <dd>
                    {TECHNIQUE_LABEL[current.technique]}. <span className="muted">{TECHNIQUE_HINT[current.technique]}</span>
                  </dd>
                </div>
                {current.ascii !== current.domain && (
                  <div>
                    <dt>Mail servers see</dt>
                    <dd className="mono">{current.ascii}</dd>
                  </div>
                )}
                <div>
                  <dt>Glovebox</dt>
                  <dd className={current.match ? 'verdict-caught' : 'verdict-missed'}>
                    {current.match ? (
                      <>
                        Flagged as a lookalike: {current.match.detail}. Its mail is treated as hostile and can never steer an action.
                      </>
                    ) : (
                      <>
                        Not flagged by name. It is still a stranger you have never written to, so its mail can never steer an action or a payment.
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          <section className="radar-bars" aria-label="Flagged by technique">
            {byTech.map(({ t, total, caught: c }) => (
              <div key={t} className="radar-bar">
                <span className="radar-bar-name">{TECHNIQUE_LABEL[t]}</span>
                <span className="radar-bar-track" aria-hidden="true">
                  <span className="radar-bar-fill" style={{ width: `${(c / total) * 100}%` }} />
                </span>
                <span className="radar-bar-n">
                  {c}/{total}
                </span>
              </div>
            ))}
          </section>
        </div>
      </div>

      <section className="radar-list">
        <div className="radar-list-head">
          <h2>Every lookalike</h2>
          <div className="radar-list-tools">
            <div className="seg" role="group" aria-label="Show">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                All {blips.length}
              </button>
              <button type="button" aria-pressed={filter === 'missed'} onClick={() => setFilter('missed')}>
                Not flagged {blips.length - caught}
              </button>
            </div>
            <button type="button" className="btn" onClick={() => void copyList()}>
              Copy as a blocklist
            </button>
          </div>
        </div>
        <ul className="radar-rows">
          {rows.map((b) => (
            <li key={b.domain}>
              <button type="button" className={`radar-row ${b.domain === selected ? 'is-on' : ''}`} onClick={() => setSelected(b.domain)} aria-pressed={b.domain === selected}>
                <span className={`radar-row-dot ${b.match ? 'blip-caught' : 'blip-missed'}`} aria-hidden="true" />
                <span className="radar-row-domain">{b.domain}</span>
                <span className="radar-row-tech">{TECHNIQUE_LABEL[b.technique]}</span>
                <span className="radar-row-verdict">{b.match ? 'Flagged' : 'Untrusted stranger'}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
