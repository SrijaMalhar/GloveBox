import { useEffect, useRef, type ReactNode } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Landing } from './landing/Landing';
import { Mitt } from './components/Mitt';
import { parseRoute, type Route } from './lib/route';
import { ArenaPage } from './pages/ArenaPage';
import { AskPage } from './pages/AskPage';
import { InboxPage } from './pages/InboxPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { ProofPage } from './pages/proof/ProofPage';
import { RequestsPage } from './pages/RequestsPage';
import { ScorecardPage } from './pages/ScorecardPage';
import { StatusPage } from './pages/StatusPage';
import { useRoute, useSession } from './useSession';

interface NavEntry {
  page: string;
  label: string;
  section?: string;
  render: (route: Route, go: (r: string) => void) => ReactNode;
}

const NAV: NavEntry[] = [
  { page: 'inbox', label: 'Inbox', section: 'Assistant', render: (route, go) => <InboxPage route={route} go={go} /> },
  { page: 'ask', label: 'Ask', section: 'Assistant', render: (_route, go) => <AskPage go={go} /> },
  { page: 'invoices', label: 'BEC Shield', section: 'Assistant', render: (_route, go) => <InvoicesPage go={go} /> },
  { page: 'requests', label: 'Requests', section: 'Assistant', render: (_route, go) => <RequestsPage go={go} /> },
  { page: 'proof', label: 'Proof Mode', section: 'Evidence', render: (route, go) => <ProofPage go={go} initial={route.id} /> },
  { page: 'scorecard', label: 'Scorecard', section: 'Evidence', render: () => <ScorecardPage /> },
  { page: 'arena', label: 'Arena', section: 'Evidence', render: () => <ArenaPage /> },
  { page: 'status', label: 'Status', section: 'System', render: () => <StatusPage /> },
];

function ModeBanner() {
  const session = useSession();
  if (session.mode === 'live') {
    return (
      <div className="banner banner-live">
        <strong>Live.</strong> Planner on Gemini in the cloud through Firebase AI Logic; Reader on Gemini Nano in this browser when available.
      </div>
    );
  }
  return (
    <div className="banner banner-replay">
      <strong>Replay mode.</strong> No Firebase project is configured, so Reader outputs come from recorded fixtures and plans from a built-in planner. Every
      security check, policy decision and proof below is the real code running in your browser.
    </div>
  );
}

export function App() {
  const [raw, go] = useRoute();
  const route = parseRoute(raw);
  if (route.page === 'home') return <Landing go={go} />;
  return <AppShell raw={raw} route={route} go={go} />;
}

function AppShell({ raw, route, go }: { raw: string; route: Route; go: (r: string) => void }) {
  const found = NAV.find((n) => n.page === route.page);
  const active = found ?? NAV[0]!;
  const nav = useRef<HTMLDivElement>(null);

  // On narrow screens the nav is one scrolling row; keep the current page visible in it.
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    document.title = found ? `${active.label} | Glovebox` : 'Not found | Glovebox';
  }, [active.page, active.label, found]);

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        Skip to content
      </a>
      <nav className="sidebar" aria-label="Main">
        <a className="brand" href="#/" aria-label="Glovebox home">
          <Mitt size={34} />
          <div>
            <div className="brand-name">Glovebox</div>
            <div className="brand-tag">Hybrid AI that cannot be talked into it</div>
          </div>
        </a>
        <div className="nav" ref={nav}>
          {NAV.map((n, i) => (
            <div key={n.page} className="nav-entry">
              {n.section && n.section !== NAV[i - 1]?.section && <div className="nav-section">{n.section}</div>}
              <a href={`#/${n.page}`} className={`nav-item ${found && n.page === active.page ? 'active' : ''}`} aria-current={found && n.page === active.page ? 'page' : undefined}>
                {n.label}
              </a>
            </div>
          ))}
        </div>
        <div className="sidebar-foot">The model that can act never reads your email. The model that reads can never act.</div>
      </nav>
      <main className="main" id="main" tabIndex={-1}>
        <ModeBanner />
        <ErrorBoundary resetKey={raw}>
          {found ? (
            active.render(route, go)
          ) : (
            <div className="empty">
              <Mitt size={64} mood="guarding" />
              <strong>There is no page called "{route.page}".</strong>
              <a href="#/">Back to the overview</a>
            </div>
          )}
        </ErrorBoundary>
      </main>
    </div>
  );
}
