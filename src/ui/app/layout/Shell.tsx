import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Mitt } from '../../components/ui/Mitt';
import { GitHubMark, REPO_URL } from '../../features/landing/icons';
import { formatBytes } from '../../lib/format';
import { useSession } from '../../hooks/useSession';
import { CommandPalette } from '../../components/navigation/CommandPalette';
import { flaggedEmails, NAV, type NavItem } from './nav';
import { openPalette } from '../../components/navigation/palette';
import { ShortcutsDialog, useGlobalKeys } from '../../components/navigation/shortcuts';
import './shell.css';

/** In-app navigation, so links can move through a view transition instead of reloading the hash. */
const GoContext = createContext<(r: string) => void>((r) => {
  window.location.hash = `/${r}`;
});

/** A plain left click navigates in place; modified clicks keep their usual meaning (new tab, and so on). */
function useNavigate() {
  const go = useContext(GoContext);
  return (route: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(route);
  };
}

/**
 * The app frame is the architecture drawn as an interface: the cloud on top,
 * the egress firewall as a wall across the screen, and everything below it
 * running on this device. The wall's numbers are measured on every request.
 */
export function Shell({ page, go, children }: { page: string | null; go: (r: string) => void; children: ReactNode }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const showShortcuts = useCallback(() => setKeysOpen(true), []);
  useEffect(() => setMoreOpen(false), [page]);
  useGlobalKeys(go, showShortcuts);

  return (
    <GoContext.Provider value={go}>
      <div className="shell">
        <a
          className="skip-link"
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
        >
          Skip to content
        </a>
        <header className="topside">
          <CloudStrip />
          <FirewallWall />
        </header>
        <div className="inside">
          <Rail page={page} />
          <main className="main" id="main" tabIndex={-1}>
            {children}
          </main>
        </div>
        <TabBar page={page} onMore={() => setMoreOpen(true)} />
        {moreOpen && <MoreSheet page={page} onClose={() => setMoreOpen(false)} />}
        <CommandPalette go={go} onShortcuts={showShortcuts} />
        {keysOpen && <ShortcutsDialog onClose={() => setKeysOpen(false)} />}
      </div>
    </GoContext.Provider>
  );
}

/** Signals a recent change for a short moment, e.g. a lamp blinking after a request. */
function useBlink(key: number, ms = 1400): boolean {
  const [on, setOn] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setOn(true);
    const t = window.setTimeout(() => setOn(false), ms);
    return () => window.clearTimeout(t);
  }, [key, ms]);
  return on;
}

function CloudStrip() {
  const session = useSession();
  const replay = session.mode === 'replay';
  const policy = session.policy.current;
  const busy = useBlink(session.firewall.all().length);
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <div className="cloud">
      <a className="cloud-brand" href="#/" aria-label="Glovebox home">
        <Mitt size={30} />
        <span>Glovebox</span>
      </a>
      <div className="cloud-zone" aria-label="Cloud components">
        <span className="zone-name">Cloud</span>
        <span className="cloud-part">
          <span className={`lamp ${replay ? 'lamp-amber' : 'lamp-green'} ${busy ? 'lamp-busy' : ''}`} aria-hidden="true" />
          <span className="part-name">Planner</span>
          <span className="part-detail">{replay ? 'replaying built-in plans' : session.settings.plannerModel}</span>
        </span>
        <span className="cloud-part cloud-part-wide">
          <span className={`lamp ${policy.mode === 'bundle' ? 'lamp-green' : 'lamp-amber'}`} aria-hidden="true" />
          <span className="part-name">Remote Config</span>
          <span className="part-detail">{policy.mode === 'bundle' ? `policy v${policy.version}, signature verified` : 'core rules only'}</span>
        </span>
      </div>
      <div className="cloud-actions">
        <button type="button" className={`mode-pill ${replay ? 'mode-replay' : 'mode-live'}`} aria-expanded={aboutOpen} onClick={() => setAboutOpen((o) => !o)}>
          {replay ? 'Replay mode' : 'Live'}
        </button>
        {aboutOpen && (
          <div className="mode-pop" role="dialog" aria-label="About this mode">
            {replay ? (
              <>
                <strong>No Firebase project is configured.</strong> Reader outputs come from recorded fixtures and plans from a built-in planner. Every security
                check, policy decision and proof is the real code, running in this browser.
              </>
            ) : (
              <>
                <strong>Live.</strong> The Planner runs on Gemini in the cloud through Firebase AI Logic; the Reader runs on Gemini Nano in this browser when it
                is available.
              </>
            )}
            <button type="button" className="mode-pop-close" onClick={() => setAboutOpen(false)} aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        <button type="button" className="search-trigger" onClick={openPalette}>
          <Icon name="search" size={16} />
          <span className="search-label">Search or jump to</span>
          <kbd>Ctrl K</kbd>
        </button>
        <a className="cloud-icon" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="Source on GitHub">
          <GitHubMark />
        </a>
      </div>
    </div>
  );
}

function FirewallWall() {
  const session = useSession();
  const crossings = session.firewall.all();
  const totals = session.firewall.totals();
  const latest = crossings.at(-1);
  const replay = session.mode === 'replay';
  const flash = useBlink(crossings.length, 900);

  return (
    <div className={`wall ${totals.leaks > 0 ? 'wall-breached' : ''}`}>
      <span className="wall-name">Egress firewall</span>
      <span className="wall-port" aria-hidden="true">
        {latest && <span key={latest.id} className={`packet ${latest.sent ? 'packet-sent' : 'packet-held'}`} />}
      </span>
      <dl className="wall-gauges" aria-live="polite">
        <div className={`gauge gauge-key ${flash ? 'gauge-flash' : ''}`}>
          <dt>Email that crossed</dt>
          <dd className="mono">{formatBytes(totals.emailBytes)}</dd>
        </div>
        <div className="gauge">
          <dt>Planner requests</dt>
          <dd>
            {replay ? (
              <>
                <span className="mono">{totals.built}</span> built, none sent
              </>
            ) : (
              <>
                <span className="mono">{totals.sent}</span> sent, <span className="mono">{formatBytes(totals.bytesSent)}</span>
              </>
            )}
          </dd>
        </div>
        {latest && (
          <div className="gauge gauge-hash">
            <dt>Last request</dt>
            <dd title={latest.sha256}>
              <span className="mono">{latest.sha256.slice(0, 10)}</span>, {latest.emailFree ? 'same hash with an empty inbox' : 'changed with the inbox'}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function useCounts(): Record<string, string | undefined> {
  const session = useSession();
  const flagged = useMemo(() => flaggedEmails(session.world).length, [session.world]);
  return { inbox: flagged ? `${flagged} flagged` : undefined };
}

function NavLink({ item, active, compact = false }: { item: NavItem; active: boolean; compact?: boolean }) {
  const counts = useCounts();
  const navigate = useNavigate();
  const count = counts[item.page];
  return (
    <a href={`#/${item.page}`} onClick={navigate(item.page)} className={`nav-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
      <Icon name={item.icon} />
      <span className="nav-label">{compact ? item.short : item.label}</span>
      {count && !compact && <span className="nav-count">{count}</span>}
    </a>
  );
}

function Rail({ page }: { page: string | null }) {
  return (
    <nav className="rail" aria-label="Main">
      {(['Assistant', 'Tools', 'Evidence', 'System'] as const).map((section) => (
        <div key={section} className="rail-group">
          <div className="rail-section">{section}</div>
          {NAV.filter((n) => n.section === section).map((n) => (
            <NavLink key={n.page} item={n} active={n.page === page} />
          ))}
        </div>
      ))}
      <DeviceParts />
      <p className="rail-foot">The model that can act never reads your email. The model that reads can never act.</p>
    </nav>
  );
}

/** What runs inside the enclosure, with the same lamps as the cloud strip. */
function DeviceParts() {
  const session = useSession();
  const policy = session.policy.current;
  const kind = session.readerKind;
  const reader =
    kind === 'fixtures'
      ? 'replaying recorded outputs'
      : kind === 'rules'
        ? 'rules only, no model'
        : kind === 'nano'
          ? 'Gemini Nano'
          : 'Nano, cloud with consent';
  return (
    <div className="device-parts" aria-label="Components on this device">
      <div className="rail-section">On this device</div>
      <div className="device-part">
        <span className={`lamp ${kind === 'nano' ? 'lamp-green' : 'lamp-amber'}`} aria-hidden="true" />
        <span>
          <span className="part-name">Reader</span> <span className="part-detail">{reader}</span>
        </span>
      </div>
      <div className="device-part">
        <span className="lamp lamp-green" aria-hidden="true" />
        <span>
          <span className="part-name">Policy</span>{' '}
          <span className="part-detail">
            core I1 to I4
            {policy.mode === 'bundle' ? `, ${policy.rules.length} signed rules` : ''}
          </span>
        </span>
      </div>
      <div className="device-part">
        <span className="lamp lamp-green" aria-hidden="true" />
        <span>
          <span className="part-name">Trust and X-ray</span> <span className="part-detail">no model involved</span>
        </span>
      </div>
    </div>
  );
}

function TabBar({ page, onMore }: { page: string | null; onMore: () => void }) {
  const primary = NAV.filter((n) => n.primary);
  const inMore = page !== null && !primary.some((n) => n.page === page);
  return (
    <nav className="tabbar" aria-label="Main">
      {primary.map((n) => (
        <NavLink key={n.page} item={n} active={n.page === page} compact />
      ))}
      <button type="button" className={`nav-link ${inMore ? 'active' : ''}`} onClick={onMore} aria-haspopup="dialog">
        <Icon name="more" />
        <span className="nav-label">More</span>
      </button>
    </nav>
  );
}

function MoreSheet({ page, onClose }: { page: string | null; onClose: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="More pages" ref={sheet} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <strong>More</strong>
          <button type="button" className="cloud-icon" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {NAV.filter((n) => !n.primary).map((n) => (
          <NavLink key={n.page} item={n} active={n.page === page} />
        ))}
        <button
          type="button"
          className="nav-link"
          onClick={() => {
            onClose();
            openPalette();
          }}
        >
          <Icon name="search" />
          <span className="nav-label">Search or jump to</span>
        </button>
        <DeviceParts />
      </div>
    </div>
  );
}
