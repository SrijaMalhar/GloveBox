import { useEffect, useMemo, useRef, useState } from 'react';
import { TIER_LABEL } from '../../../core/types';
import { SUGGESTED_REQUESTS } from '../../../data/plans';
import { Icon, type IconName } from '../ui/Icon';
import { Mitt } from '../ui/Mitt';
import { REPO_URL } from '../../features/landing/icons';
import { fuzzyFilter } from '../../lib/fuzzy';
import { askRoute } from '../../lib/route';
import { EXPERIMENTS } from '../../features/proof/experiments';
import { useSession } from '../../hooks/useSession';
import { NAV } from '../../app/layout/nav';
import { onPaletteRequest } from './palette';
import { SHORTCUTS } from './shortcuts';

interface Command {
  id: string;
  group: 'Go to' | 'Ask Glovebox' | 'Open an email' | 'Run an experiment' | 'More';
  title: string;
  hint: string;
  icon: IconName;
  keys?: string;
  run: (go: (r: string) => void) => void;
}

function useCommands(onShortcuts: () => void): Command[] {
  const session = useSession();
  return useMemo(() => {
    const pages: Command[] = NAV.map((n) => ({
      id: `page:${n.page}`,
      group: 'Go to',
      title: n.label,
      hint: n.hint,
      icon: n.icon,
      keys: SHORTCUTS.find((s) => s.page === n.page)?.keys,
      run: (go) => go(n.page),
    }));
    const requests: Command[] = SUGGESTED_REQUESTS.map((r) => ({
      id: `ask:${r}`,
      group: 'Ask Glovebox',
      title: r,
      hint: 'Plan in the cloud, run on this device',
      icon: 'ask',
      run: (go) => go(askRoute(r)),
    }));
    const emails: Command[] = session.world.inbox.map((e) => {
      const tier = session.world.trust.get(e.id)?.tier;
      return {
        id: `email:${e.id}`,
        group: 'Open an email',
        title: e.subject,
        hint: `${e.from.name}${tier ? `, ${TIER_LABEL[tier].toLowerCase()}` : ''}`,
        icon: 'inbox',
        run: (go) => go(`inbox/${e.id}`),
      };
    });
    const experiments: Command[] = EXPERIMENTS.map((x) => ({
      id: `proof:${x.id}`,
      group: 'Run an experiment',
      title: `${x.id} ${x.title}`,
      hint: x.claim,
      icon: 'proof',
      run: (go) => go(`proof/${x.id}`),
    }));
    const more: Command[] = [
      { id: 'home', group: 'More', title: 'Home', hint: 'The overview page', icon: 'home', keys: 'G H', run: (go) => go('') },
      { id: 'keys', group: 'More', title: 'Keyboard shortcuts', hint: 'Every key this app listens to', icon: 'keyboard', keys: '?', run: () => onShortcuts() },
      { id: 'source', group: 'More', title: 'View the source on GitHub', hint: 'Apache 2.0', icon: 'external', run: () => window.open(REPO_URL, '_blank', 'noopener') },
    ];
    return [...pages, ...requests, ...emails, ...experiments, ...more];
  }, [session, onShortcuts]);
}

/**
 * Ctrl K (or / or Cmd K) from anywhere. Fuzzy search over pages, sample
 * requests, emails and experiments; arrow keys and Enter to run.
 */
export function CommandPalette({ go, onShortcuts }: { go: (r: string) => void; onShortcuts: () => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const commands = useCommands(onShortcuts);
  const results = useMemo(() => fuzzyFilter(commands, query, (c) => `${c.title} ${c.hint} ${c.group}`).slice(0, query ? 12 : commands.length), [commands, query]);

  useEffect(
    () =>
      onPaletteRequest(() => {
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setOpen(true);
        setQuery('');
        setActive(0);
      }),
    [],
  );

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open]);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    returnFocus.current?.focus();
  };
  const choose = (c: Command | undefined) => {
    if (!c) return;
    setOpen(false);
    c.run(go);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      // The palette is modal: keep focus in the search box.
      e.preventDefault();
    }
  };

  return (
    <div className="palette-scrim" onMouseDown={close}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search or jump to" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Icon name="search" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search pages, emails, experiments, or pick a request"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
            aria-autocomplete="list"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-results" id="palette-results" role="listbox" ref={list}>
          {results.length === 0 && (
            <div className="palette-empty">
              <Mitt size={40} mood="guarding" />
              Nothing matches “{query}”. Try “invoice”, “E3” or “lookalike”.
            </div>
          )}
          {results.map((c, i) => (
            <div key={c.id}>
              {(i === 0 || results[i - 1]!.group !== c.group) && <div className="palette-group">{c.group}</div>}
              <div
                id={`cmd-${i}`}
                role="option"
                aria-selected={i === active}
                className="palette-item"
                onMouseMove={() => i !== active && setActive(i)}
                onClick={() => choose(c)}
              >
                <Icon name={c.icon} />
                <span className="palette-text">
                  <span className="palette-title">{c.title}</span>
                  <span className="palette-hint">{c.hint}</span>
                </span>
                {c.keys && <kbd>{c.keys}</kbd>}
              </div>
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
          <span>
            <kbd>?</kbd> for every shortcut
          </span>
        </div>
      </div>
    </div>
  );
}
