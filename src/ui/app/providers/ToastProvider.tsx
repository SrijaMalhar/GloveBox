import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';
import './toast.css';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastInput {
  title: string;
  detail?: string;
  tone?: ToastTone;
}

interface Toast extends Required<Omit<ToastInput, 'detail'>> {
  id: number;
  detail?: string;
  leaving: boolean;
}

const ToastContext = createContext<(t: ToastInput) => void>(() => undefined);

/** Shows a short confirmation. Errors stay until dismissed; everything else leaves after a few seconds. */
export function useToast() {
  return useContext(ToastContext);
}

const LIFETIME = 4200;
const EXIT = 180;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    setToasts((all) => all.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), EXIT);
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);

  const schedule = useCallback(
    (id: number) => {
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), LIFETIME),
      );
    },
    [dismiss],
  );

  const push = useCallback(
    (input: ToastInput) => {
      const id = next.current++;
      const tone = input.tone ?? 'success';
      // Keep the stack short: the oldest goes when a fourth arrives.
      setToasts((all) => [...all.slice(-2), { id, title: input.title, detail: input.detail, tone, leaving: false }]);
      if (tone !== 'error') schedule(id);
    },
    [schedule],
  );

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast toast-${t.tone} ${t.leaving ? 'is-leaving' : ''}`}
            role={t.tone === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => {
              window.clearTimeout(timers.current.get(t.id));
            }}
            onMouseLeave={() => t.tone !== 'error' && schedule(t.id)}
          >
            <span className="toast-lamp" aria-hidden="true" />
            <div className="toast-body">
              <strong>{t.title}</strong>
              {t.detail && <span>{t.detail}</span>}
            </div>
            <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
