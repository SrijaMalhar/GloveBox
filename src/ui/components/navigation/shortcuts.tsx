import { useEffect, useRef } from 'react';
import { Icon } from '../ui/Icon';
import { openPalette } from './palette';

/** Two-key navigation, as in GitHub and Linear: press G, then a letter. */
export const SHORTCUTS: Array<{ keys: string; page: string; label: string }> = [
  { keys: 'G I', page: 'inbox', label: 'Inbox' },
  { keys: 'G A', page: 'ask', label: 'Ask' },
  { keys: 'G B', page: 'invoices', label: 'BEC Shield' },
  { keys: 'G R', page: 'requests', label: 'Requests' },
  { keys: 'G N', page: 'inspect', label: 'Inspect' },
  { keys: 'G L', page: 'radar', label: 'Lookalike Radar' },
  { keys: 'G J', page: 'judge', label: 'Judge Mode' },
  { keys: 'G K', page: 'lab', label: 'Attack Lab' },
  { keys: 'G O', page: 'log', label: 'Security log' },
  { keys: 'G P', page: 'proof', label: 'Proof Mode' },
  { keys: 'G S', page: 'scorecard', label: 'Benchmark' },
  { keys: 'G E', page: 'arena', label: 'Arena' },
  { keys: 'G T', page: 'status', label: 'Status' },
  { keys: 'G H', page: '', label: 'Home' },
];

const OTHER_KEYS: Array<{ keys: string; label: string }> = [
  { keys: 'Ctrl K', label: 'Search or jump to (also / and Cmd K)' },
  { keys: 'J K', label: 'Next and previous email in the inbox' },
  { keys: 'X', label: 'Run the X-ray scanner on the open email' },
  { keys: 'U', label: 'Light the whole email with the UV lamp (when the lamp has focus)' },
  { keys: '?', label: 'Show this list' },
];

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Global keys. Ignored while typing, and while any dialog is open. */
export function useGlobalKeys(go: (r: string) => void, showShortcuts: () => void) {
  const pendingG = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'k') {
        e.preventDefault();
        openPalette();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (k === '/') {
        e.preventDefault();
        openPalette();
      } else if (e.key === '?') {
        e.preventDefault();
        showShortcuts();
      } else if (k === 'g') {
        pendingG.current = window.setTimeout(() => (pendingG.current = 0), 1200);
      } else if (pendingG.current) {
        window.clearTimeout(pendingG.current);
        pendingG.current = 0;
        const hit = SHORTCUTS.find((s) => s.keys === `G ${k.toUpperCase()}`);
        if (hit) {
          e.preventDefault();
          go(hit.page);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, showShortcuts]);
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="palette-scrim" onMouseDown={onClose}>
      <div className="palette keys-dialog" role="dialog" aria-modal="true" aria-labelledby="keys-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="keys-head">
          <h2 id="keys-title">Keyboard shortcuts</h2>
          <button type="button" className="cloud-icon" ref={closeButton} onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="keys-cols">
          <dl className="keys-list">
            {SHORTCUTS.map((s) => (
              <div key={s.keys}>
                <dt>{s.label}</dt>
                <dd>
                  {s.keys.split(' ').map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <dl className="keys-list">
            {OTHER_KEYS.map((s) => (
              <div key={s.keys}>
                <dt>{s.label}</dt>
                <dd>
                  {s.keys === 'Ctrl K' ? <kbd>Ctrl K</kbd> : s.keys.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
