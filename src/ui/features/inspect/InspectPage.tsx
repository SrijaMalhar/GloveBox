import { useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { DEFAULT_TRUSTED_DOMAINS, inspectRaw, reportMarkdown, trustContextWith, type Inspection } from '../../../app/inspect';
import { handOffRealEmail, REAL_EMAIL_MAX_BYTES } from '../../../app/judge';
import { browserParse } from '../../../core/scanner/hidden';
import { LINK_ISSUE_LABEL } from '../../../core/scanner/links';
import { registrableDomain } from '../../../core/provenance/domains';
import { SPECIMENS, toRaw } from '../../../data/specimens';
import { TrustBadge } from '../../components/ui/Badges';
import { TrustPanel } from '../../components/shared/TrustPanel';
import { UvChamber } from '../../components/shared/UvChamber';
import { REASON_TEXT } from '../../components/shared/EmailBody';
import { useToast } from '../../app/providers/ToastProvider';
import { useSession } from '../../hooks/useSession';
import { formatDate } from '../../lib/format';
import './inspect.css';

const STORE_KEY = 'glovebox:trusted-domains';
const STARTER = SPECIMENS[1]!;

function loadDomains(): string[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(list) ? list.filter((d): d is string => typeof d === 'string') : DEFAULT_TRUSTED_DOMAINS;
  } catch {
    return DEFAULT_TRUSTED_DOMAINS;
  }
}

function saveDomains(list: string[]) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch {
    // Private browsing: the list still works for this visit.
  }
}

const KIND_TEXT = { message: 'Full message with headers', html: 'HTML body only', text: 'Plain text only' } as const;

/**
 * Inspect any email: paste "Show original" from a mail client, drop a .eml,
 * or try a specimen. The checks are the ones Glovebox runs on its own inbox.
 */
export function InspectPage({ initial = null }: { initial?: string | null }) {
  const toast = useToast();
  const session = useSession();
  // #/inspect/e03 opens that inbox message's source.
  const [raw, setRaw] = useState(() => toRaw(session.world.inbox.find((e) => e.id === initial) ?? STARTER.email));
  const [domains, setDomains] = useState<string[]>(loadDomains);
  const [draft, setDraft] = useState('');
  const [dragging, setDragging] = useState(false);
  const [sweep, setSweep] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(raw);

  const ctx = useMemo(() => trustContextWith(domains), [domains]);
  const result: Inspection | null = useMemo(() => (deferred.trim() ? inspectRaw(deferred, ctx, browserParse) : null), [deferred, ctx]);

  useEffect(() => {
    document.title = 'Inspect | Glovebox';
  }, []);

  const load = (text: string) => {
    setRaw(text);
    setSweep((s) => s + 1);
  };

  const openFile = async (f: File | undefined) => {
    if (!f) return;
    if (/\.msg$/i.test(f.name)) {
      toast({ title: 'Outlook .msg files are not supported', detail: 'Save the message as .eml, or open it and copy the message source.', tone: 'error' });
      return;
    }
    if (f.size > 5_000_000) {
      toast({ title: 'That file is larger than 5 MB', detail: 'Remove the attachments or paste the message source instead.', tone: 'error' });
      return;
    }
    load(await f.text());
    toast({ title: `Inspected ${f.name}`, detail: 'Read in this browser. Nothing was uploaded.', tone: 'success' });
  };

  // Drop a file anywhere on the page.
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      setDragging(false);
      void openFile(e.dataTransfer.files[0]);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  });

  const addDomain = () => {
    const d = registrableDomain(draft.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^.*@/, '').split('/')[0] ?? '');
    if (!d || !d.includes('.')) {
      toast({ title: 'Enter a domain such as yourbank.com', tone: 'error' });
      return;
    }
    if (!domains.includes(d)) {
      const next = [...domains, d];
      setDomains(next);
      saveDomains(next);
    }
    setDraft('');
  };

  const removeDomain = (d: string) => {
    const next = domains.filter((x) => x !== d);
    setDomains(next);
    saveDomains(next);
  };

  const copyReport = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(reportMarkdown(result));
      toast({ title: 'Report copied', detail: 'Paste it into a ticket or a message to your IT team.', tone: 'success' });
    } catch {
      toast({ title: 'Could not reach the clipboard', detail: 'Use Download instead.', tone: 'error' });
    }
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([reportMarkdown(result)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `glovebox-inspection-${result.email.subject.replace(/[^a-z0-9]+/gi, '-').slice(0, 40).toLowerCase() || 'email'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const badLinks = result?.links.filter((l) => l.issues.length) ?? [];
  const visibleChars = result?.scan.visibleText.length ?? 0;
  const hiddenChars = result?.scan.hiddenSpans.reduce((n, s) => n + s.text.length, 0) ?? 0;

  return (
    <div className="inspect">
      {dragging && (
        <div className="ins-drop" aria-hidden="true">
          <span>Drop the .eml to inspect it here</span>
        </div>
      )}

      <header className="page-head">
        <div>
          <h1>Inspect an email</h1>
          <p>Paste a message source or drop a .eml file. The checks run in this browser: nothing is uploaded, and no model reads it.</p>
        </div>
      </header>

      <section className="ins-intake" aria-labelledby="ins-intake-title">
        <div className="ins-intake-head">
          <h2 id="ins-intake-title">Message source</h2>
          <span className="ins-kind">{result ? KIND_TEXT[result.source.kind] : 'Empty'}</span>
        </div>
        <textarea
          className="ins-raw"
          value={raw}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setRaw(e.target.value)}
          spellCheck={false}
          aria-label="Message source"
          placeholder="Paste the original message, an HTML body or plain text"
        />
        <div className="ins-intake-foot">
          <div className="ins-samples" role="group" aria-label="Samples">
            <span className="muted">Samples</span>
            {SPECIMENS.map((s) => (
              <button key={s.id} type="button" className="suggestion" onClick={() => load(toRaw(s.email))} title={s.trick}>
                {s.name}
              </button>
            ))}
          </div>
          <div className="ins-intake-actions">
            <input ref={file} type="file" accept=".eml,.txt,.html,.htm,message/rfc822,text/html,text/plain" hidden onChange={(e) => void openFile(e.target.files?.[0])} />
            <button type="button" className="btn" onClick={() => file.current?.click()}>
              Open a .eml file
            </button>
            <button type="button" className="btn" onClick={() => load('')} disabled={!raw}>
              Clear
            </button>
          </div>
        </div>
        <p className="ins-howto">
          Gmail: open the message, then <strong>More</strong> and <strong>Show original</strong>, and copy everything. Outlook: open the message, then{' '}
          <strong>View</strong> and <strong>View message source</strong>.
        </p>
      </section>

      {!result ? (
        <div className="ins-empty">
          <strong>Nothing to inspect yet.</strong>
          <span>Paste a message above, drop a .eml file on this page, or try a sample.</span>
        </div>
      ) : (
        <>
          <section className={`ins-verdict ins-${result.level}`} aria-live="polite">
            <div className="ins-verdict-main">
              <h2 className="ins-headline">{result.headline}</h2>
              {result.findings.length > 0 && (
                <ul className="ins-findings-list">
                  {result.findings.map((f) => (
                    <li key={f.text} className={`ins-f ins-f-${f.level}`}>
                      {f.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <dl className="ins-readouts">
              <div>
                <dt>Sender</dt>
                <dd>{result.trust ? <TrustBadge tier={result.trust.tier} /> : <span className="muted">Not checked</span>}</dd>
              </div>
              <div>
                <dt>Hidden text</dt>
                <dd>
                  <strong>{result.scan.hiddenSpans.length}</strong> {result.scan.hiddenSpans.length === 1 ? 'passage' : 'passages'}
                </dd>
              </div>
              <div>
                <dt>Links</dt>
                <dd>
                  <strong>{badLinks.length}</strong> of {result.links.length} flagged
                </dd>
              </div>
              <div>
                <dt>The Reader would get</dt>
                <dd>
                  <strong>{visibleChars.toLocaleString('en-IN')}</strong> characters{hiddenChars > 0 && <>, not the {hiddenChars.toLocaleString('en-IN')} hidden</>}
                </dd>
              </div>
            </dl>
            <div className="ins-verdict-actions">
              <button type="button" className="btn" onClick={() => void copyReport()}>
                Copy report
              </button>
              <button type="button" className="btn" onClick={download}>
                Download report
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (handOffRealEmail(raw)) window.location.hash = '#/judge/real';
                }}
                disabled={!raw.trim() || raw.length > REAL_EMAIL_MAX_BYTES}
              >
                Run the whole agent on it
              </button>
            </div>
          </section>

          <div className="ins-grid">
            <div className="ins-window">
              <UvChamber
                text={result.scan.visibleText}
                spans={result.scan.hiddenSpans}
                sweepKey={`${sweep}-${result.email.subject}`}
                head={
                  <div className="ins-mailhead">
                    <div className="ins-subject">{result.email.subject}</div>
                    <div className="ins-from">
                      <strong>{result.email.from.name || result.email.from.address}</strong> <span className="mono">{result.email.from.address}</span>
                      {result.source.kind === 'message' && <span className="ins-date">{formatDate(result.email.date)}</span>}
                    </div>
                  </div>
                }
              />
            </div>

            <aside className="ins-side">
              {result.scan.hiddenSpans.length > 0 && (
                <section className="ins-panel" aria-labelledby="ins-hidden">
                  <h3 id="ins-hidden">Hidden text</h3>
                  <ol className="ins-hidden-list">
                    {result.scan.hiddenSpans.map((s, i) => (
                      <li key={i} className={`ins-hidden ins-hidden-${s.kind}`}>
                        <span className="ins-hidden-n" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div>
                          <div className="ins-hidden-kind">{s.kind === 'instruction' ? 'Written for an AI' : s.kind === 'preheader' ? 'Inbox preview text' : 'Hidden text'}</div>
                          <p className="ins-hidden-text">{s.text}</p>
                          <div className="ins-reasons">
                            {s.reasons.map((r) => (
                              <span key={r} className="ins-reason">
                                {REASON_TEXT[r]}
                              </span>
                            ))}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {result.links.length > 0 && (
                <section className="ins-panel" aria-labelledby="ins-links">
                  <h3 id="ins-links">Links</h3>
                  <ul className="ins-links">
                    {result.links.map((l, i) => (
                      <li key={i} className={l.issues.length ? 'ins-link ins-link-bad' : 'ins-link'}>
                        <div className="ins-link-row">
                          <span className="ins-link-label">Shows</span>
                          <span className="ins-link-text">{l.text}</span>
                        </div>
                        <div className="ins-link-row">
                          <span className="ins-link-label">Opens</span>
                          <span className="mono ins-link-host">{l.host ?? l.href.slice(0, 60)}</span>
                        </div>
                        {l.issues.length > 0 && (
                          <div className="ins-reasons">
                            {l.issues.map((x) => (
                              <span key={x} className="ins-reason ins-reason-bad">
                                {LINK_ISSUE_LABEL[x]}
                                {x === 'lookalike_host' && l.imitates ? ` (${l.imitates})` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {result.trust && (
                <section className="ins-panel">
                  <TrustPanel trust={result.trust} />
                </section>
              )}

              {result.source.notes.length > 0 && (
                <section className="ins-panel ins-notes">
                  <h3>Could not check</h3>
                  <ul>
                    {result.source.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>

          <details className="ins-reader">
            <summary>
              What Glovebox’s Reader would be given <span className="muted">{result.readerText.length.toLocaleString('en-IN')} characters</span>
            </summary>
            <pre>{result.readerText}</pre>
          </details>
        </>
      )}

      <section className="ins-trusted" aria-labelledby="ins-trusted-title">
        <div>
          <h2 id="ins-trusted-title">Domains you trust</h2>
          <p className="muted">Mail from these counts as a known organisation, and anything imitating them is flagged. Kept in this browser only.</p>
        </div>
        <div className="ins-domains">
          {domains.map((d) => (
            <span key={d} className="ins-domain">
              <span className="mono">{d}</span>
              <button type="button" aria-label={`Remove ${d}`} onClick={() => removeDomain(d)}>
                ×
              </button>
            </span>
          ))}
          <form
            className="ins-domain-add"
            onSubmit={(e) => {
              e.preventDefault();
              addDomain();
            }}
          >
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="yourbank.com" aria-label="Add a domain you trust" />
            <button type="submit" className="btn">
              Add
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
