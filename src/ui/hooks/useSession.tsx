import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { prefersReducedMotion } from '../lib/motion';
import type { Session } from '../../app/session';

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

/** Returns the session and re-renders whenever it announces a change (policy, audit, device status). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  const [, setTick] = useState(0);
  useEffect(() => session?.subscribe(() => setTick((t) => t + 1)), [session]);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}

/** Hash-based routing so the same build works on Firebase Hosting and GitHub Pages. */
export function useRoute(): [string, (r: string) => void] {
  const read = () => window.location.hash.replace(/^#\/?/, '');
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // Navigation runs inside a view transition where the browser has one, so
  // the page eases from one screen to the next instead of jumping.
  const go = useCallback((r: string) => {
    const apply = () => {
      flushSync(() => setRoute(r));
      window.location.hash = `/${r}`;
    };
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (doc.startViewTransition && !prefersReducedMotion() && r !== read()) doc.startViewTransition(apply);
    else apply();
  }, []);
  return [route, go];
}
