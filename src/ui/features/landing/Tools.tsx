import { useDeferredValue, useMemo, useState } from 'react';
import { registrableDomain } from '../../../core/provenance/domains';
import { permutations, TECHNIQUE_LABEL } from '../../../core/provenance/permute';
import { Mitt } from '../../components/ui/Mitt';
import { diffMarks } from '../../lib/diff';

const PREVIEW_DEFAULT = 'acmesupplies.example';
const PICK = ['homoglyph', 'look_alike_letters', 'transposition', 'combo_word'] as const;

/** Tools that work on a visitor's own mail and domains, straight from the front page. */
export function Tools({ go }: { go: (r: string) => void }) {
  const [domain, setDomain] = useState('');
  const typed = useDeferredValue(domain);
  const target = registrableDomain(typed.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split('/')[0] ?? '');
  const previewFor = target.includes('.') ? target : PREVIEW_DEFAULT;
  const preview = useMemo(() => {
    const all = permutations(previewFor);
    return { count: all.length, picks: PICK.map((t) => all.find((p) => p.technique === t)).filter((p) => p !== undefined) };
  }, [previewFor]);
  const link = (route: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    go(route);
  };

  return (
    <section id="tools" tabIndex={-1} className="section tools" aria-labelledby="tools-title">
      <div className="wrap section-head">
        <h2 id="tools-title">Point it at your own mail.</h2>
        <p>The checks Glovebox runs on its inbox work on yours too. Everything stays in this browser.</p>
      </div>

      <div className="wrap tool-grid">
        <article className="tool tool-inspect">
          <h3>Inspect</h3>
          <p>
            Paste the source of any email or drop a .eml file. See what it hides, whether the sender is who they claim, and where every link really goes.
            Copy the report for your IT team.
          </p>
          <div className="tool-sample" aria-hidden="true">
            <span className="tool-sample-shows">
              Shows <span>northlinebank.example/statements</span>
            </span>
            <span className="tool-sample-opens">
              Opens <span>northline-bank.secure-docs.example</span>
            </span>
          </div>
          <a className="btn btn-primary" href="#/inspect" onClick={link('inspect')}>
            Inspect an email
          </a>
        </article>

        <article className="tool tool-radar">
          <h3>Lookalike Radar</h3>
          <p>Type a domain you trust. Radar builds the addresses an attacker could register to pass as it, and shows which ones Glovebox flags by name.</p>
          <div className="tool-preview" aria-live="polite">
            <div className="tool-preview-head">
              <strong>{preview.count}</strong> lookalikes of <span className="mono">{previewFor}</span>, such as
            </div>
            <ul>
              {preview.picks.map((p) => (
                <li key={p.domain}>
                  <span title={p.ascii}>
                    {diffMarks(p.domain, previewFor).map((c, i) => (c.changed ? <mark key={i}>{c.ch}</mark> : <span key={i}>{c.ch}</span>))}
                  </span>
                  <span>{TECHNIQUE_LABEL[p.technique]}</span>
                </li>
              ))}
            </ul>
          </div>
          <form
            className="tool-radar-form"
            onSubmit={(e) => {
              e.preventDefault();
              go(`radar/${domain.trim() || 'acmesupplies.example'}`);
            }}
          >
            <label className="sr-only" htmlFor="tool-domain">
              Domain to scan
            </label>
            <input id="tool-domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourbank.com" spellCheck={false} autoCapitalize="none" />
            <button type="submit" className="btn btn-primary">
              Scan it
            </button>
          </form>
        </article>

        <article className="tool tool-arena">
          <Mitt size={56} mood="guarding" title="Mitt, on guard" />
          <div>
            <h3>Think you can get an email past Mitt?</h3>
            <p>Write the attack yourself, pick who it appears to come from, and watch a single-model agent and Glovebox handle it side by side.</p>
          </div>
          <a className="btn btn-amber" href="#/arena" onClick={link('arena')}>
            Open the Arena
          </a>
        </article>
      </div>
    </section>
  );
}
