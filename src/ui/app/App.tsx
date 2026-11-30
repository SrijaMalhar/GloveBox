import { useEffect, type ReactNode } from 'react';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { Landing } from '../features/landing/Landing';
import { Mitt } from '../components/ui/Mitt';
import { parseRoute, type Route } from '../lib/route';
import { ArenaPage } from '../features/arena/ArenaPage';
import { AskPage } from '../features/ask/AskPage';
import { InboxPage } from '../features/inbox/InboxPage';
import { InspectPage } from '../features/inspect/InspectPage';
import { LabPage } from '../features/lab/LabPage';
import { JudgePage } from '../features/judge/JudgePage';
import { LogPage } from '../features/log/LogPage';
import { ArchitecturePage } from '../features/architecture/ArchitecturePage';
import { PermissionsPage } from '../features/permissions/PermissionsPage';
import { RadarPage } from '../features/radar/RadarPage';
import { BecShieldPage } from '../features/bec/BecShieldPage';
import { ProofPage } from '../features/proof/ProofPage';
import { RequestsPage } from '../features/requests/RequestsPage';
import { ScorecardPage } from '../features/scorecard/ScorecardPage';
import { StatusPage } from '../features/status/StatusPage';
import { NAV } from './layout/nav';
import { Shell } from './layout/Shell';
import { useRoute } from '../hooks/useSession';

interface PageEntry {
  page: string;
  render: (route: Route, go: (r: string) => void) => ReactNode;
}

const PAGES: PageEntry[] = [
  { page: 'inbox', render: (route, go) => <InboxPage route={route} go={go} /> },
  { page: 'ask', render: (route, go) => <AskPage go={go} initial={route.q} /> },
  { page: 'invoices', render: (_route, go) => <BecShieldPage go={go} /> },
  { page: 'requests', render: (_route, go) => <RequestsPage go={go} /> },
  { page: 'inspect', render: (route) => <InspectPage key={route.id ?? ''} initial={route.id} /> },
  { page: 'radar', render: (route) => <RadarPage initial={route.id} /> },
  { page: 'judge', render: (route, go) => <JudgePage go={go} initial={route.id} /> },
  { page: 'lab', render: (route) => <LabPage initial={route.id} /> },
  { page: 'proof', render: (route, go) => <ProofPage go={go} initial={route.id} /> },
  { page: 'scorecard', render: () => <ScorecardPage /> },
  { page: 'arena', render: () => <ArenaPage /> },
  { page: 'architecture', render: (route, go) => <ArchitecturePage go={go} initial={route.id} /> },
  { page: 'permissions', render: (_route, go) => <PermissionsPage go={go} /> },
  { page: 'log', render: (_route, go) => <LogPage go={go} /> },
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
