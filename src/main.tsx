// Self-hosted fonts: no third-party font requests, and the CSP stays 'self'.
// Archivo with its width axis: expanded for display, normal for reading.
import '@fontsource-variable/archivo/wdth.css';
// IBM Plex Mono, for real data only.
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
// IBM Plex Sans and Condensed: the front page keeps its original type.
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans-condensed/600.css';
// Tokens, then base styles, load before any page stylesheet so pages can build on them.
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Session } from './app/session';
import { App } from './ui/app/App';
import { Mitt } from './ui/components/ui/Mitt';
import { SessionProvider } from './ui/hooks/useSession';
import { ToastProvider } from './ui/app/providers/ToastProvider';

function Boot() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Session.create().then(setSession, (err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);
  if (error) {
    return (
      <div className="loading">
        <Mitt size={72} mood="alert" />
        <strong>Glovebox could not start.</strong>
        <code>{error}</code>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="loading">
        <Mitt size={72} />
        <span>Verifying the signed policy and scoring your inbox on this device…</span>
      </div>
    );
  }
  return (
    <SessionProvider session={session}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </SessionProvider>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
);
