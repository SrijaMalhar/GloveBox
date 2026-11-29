import { useEffect, type ReactNode } from 'react';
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
import { NAV } from './shell/nav';
import { Shell } from './shell/Shell';
import { useRoute } from './useSession';

interface PageEntry {
  page: string;
  render: (route: Route, go: (r: string) => void) => ReactNode;
}

const PAGES: PageEntry[] = [
  { page: 'inbox', render: (route, go) => <InboxPage route={route} go={go} /> },
  { page: 'ask', render: (route, go) => <AskPage go={go} initial={route.q} /> },
  { page: 'invoices', render: (_route, go) => <InvoicesPage go={go} /> },
  { page: 'requests', render: (_route, go) => <RequestsPage go={go} /> },
  { page: 'proof', render: (route, go) => <ProofPage go={go} initial={route.id} /> },
  { page: 'scorecard', render: () => <ScorecardPage /> },
  { page: 'arena', render: () => <ArenaPage /> },
  { page: 'status', render: () => <StatusPage /> },
];

export function App() {
  const [raw, go] = useRoute();
  const route = parseRoute(raw);
  if (route.page === 'home') return <Landing go={go} />;
  return <AppShell raw={raw} route={route} go={go} />;
}

function AppShell({ raw, route, go }: { raw: string; route: Route; go: (r: string) => void }) {
  const found = PAGES.find((n) => n.page === route.page);
  const label = NAV.find((n) => n.page === route.page)?.label;

  useEffect(() => {
    document.title = found && label ? `${label} | Glovebox` : 'Not found | Glovebox';
  }, [found, label]);

  return (
    <Shell page={found ? found.page : null} go={go}>
      <ErrorBoundary resetKey={raw}>
        {found ? (
          found.render(route, go)
        ) : (
          <div className="empty">
            <Mitt size={64} mood="guarding" />
            <strong>There is no page called "{route.page}".</strong>
            <a href="#/">Back to the overview</a>
          </div>
        )}
      </ErrorBoundary>
    </Shell>
  );
}
