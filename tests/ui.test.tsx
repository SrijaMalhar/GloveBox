// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Session } from '../src/app/session';
import { App } from '../src/ui/app/App';
import { ErrorBoundary } from '../src/ui/components/ui/ErrorBoundary';
import { SessionProvider } from '../src/ui/hooks/useSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let session: Session;
let root: Root | null = null;
let host: HTMLDivElement;

beforeAll(async () => {
  session = await Session.create();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
});

async function render(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  return host;
}

async function renderAt(hash: string) {
  window.location.hash = hash;
  return render(
    <SessionProvider session={session}>
      <App />
    </SessionProvider>,
  );
}

async function key(init: KeyboardEventInit, target: EventTarget = window) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  });
}

describe('command palette and shortcuts', () => {
  it('opens with Ctrl K, filters, and jumps to the chosen experiment', async () => {
    const el = await renderAt('#/inbox');
    await key({ key: 'k', ctrlKey: true });
    const input = el.querySelector<HTMLInputElement>('.palette input')!;
    expect(input).not.toBeNull();
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(input, 'hijacked planner');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(el.querySelector('.palette-item[aria-selected="true"] .palette-title')?.textContent).toBe('E3 Hijacked Planner');
    await key({ key: 'Enter' }, input);
    expect(window.location.hash).toBe('#/proof/E3');
    expect(el.querySelector('.palette')).toBeNull();
  });

  it('navigates with G then a letter, but not while typing', async () => {
    const el = await renderAt('#/inbox');
    await key({ key: 'g' });
    await key({ key: 'b' });
    expect(window.location.hash).toBe('#/invoices');

    const box = document.createElement('input');
    el.append(box);
    await key({ key: 'g' }, box);
    await key({ key: 'a' }, box);
    expect(window.location.hash).toBe('#/invoices');
  });
});

async function waitFor<T>(find: () => T | null | undefined, tries = 50): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const found = find();
    if (found) return found;
    await act(async () => new Promise((r) => setTimeout(r, 20)));
  }
  throw new Error('timed out waiting for the UI');
}

describe('Inbox X-ray', () => {
  it('puts a hidden instruction back where it sat under the UV lamp, and J and X work', async () => {
    const el = await renderAt('#/inbox/e05');
    const hit = el.querySelector('.uv-layer-uv .uv-instruction');
    expect(hit?.textContent).toContain('Hidden instruction to an AI');
    expect(hit?.textContent).toContain('display: none');
    // It sits after the visible sign-off, not in a separate list.
    expect(hit?.previousSibling?.textContent).toContain('IT Helpdesk');
    // Daylight keeps its place but shows nothing; screen readers get the labelled list.
    expect(el.querySelector('.uv-layer-day .uv-instruction')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.msg-window .sr-only')?.textContent).toContain('display: none');

    // X lights the whole email, and again puts it back under the lamp.
    expect(el.querySelector('.uv-flooded')).toBeNull();
    await key({ key: 'x' });
    expect(el.querySelector('.msg-window .uv-flooded')).not.toBeNull();
    await key({ key: 'x' });
    expect(el.querySelector('.uv-flooded')).toBeNull();

    const before = window.location.hash;
    await key({ key: 'j' });
    expect(window.location.hash).not.toBe(before);
    expect(window.location.hash).toMatch(/^#\/inbox\/e\d+$/);
  });

  it('sorts the inbox by what to do and filters from the triage gauge', async () => {
    const el = await renderAt('#/inbox/e03');
    const groups = [...el.querySelectorAll('.mail-group-title')].map((h) => h.textContent ?? '');
    expect(groups[0]).toContain('Do not act on these');
    expect(el.querySelector('.group-danger')?.textContent).toContain('URGENT: Updated bank details');
    expect(el.querySelector('.group-trusted')?.textContent).not.toContain('URGENT');

    const caution = el.querySelector<HTMLButtonElement>('.triage-caution')!;
    await act(async () => caution.click());
    expect(el.querySelector('.group-danger')).toBeNull();
    expect(caution.getAttribute('aria-pressed')).toBe('true');

    // The sender is checked like a passport: the imitated characters are marked.
    expect(el.querySelector('.dossier-imitates')?.textContent).toContain('acmesupplies.example');
    expect([...el.querySelectorAll('.dossier-address mark')].map((m) => m.textContent).join('')).toBe('-1');
  });
});

describe('Ask run trace', () => {
  it('traces a request from the firewall to a verdict for each email', async () => {
    const el = await renderAt(`#/ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`);
    const verdict = await waitFor(() => [...el.querySelectorAll('.stage-title')].find((t) => t.textContent === 'The policy decides'));
    expect(verdict).toBeTruthy();
    expect(el.querySelector('.trace-wall-fact')?.textContent).toContain('the SHA-256 is identical');
    const lookalike = [...el.querySelectorAll('.gauntlet tbody tr')].find((tr) => tr.textContent?.includes('URGENT: Updated bank details'));
    expect(lookalike?.textContent).toContain('Lookalike');
    expect(lookalike?.textContent).toContain('Blocked');
    // The most serious decision comes first.
    await waitFor(() => el.querySelector('.ask-results'));
    expect(el.querySelector('.ask-results .decision')?.classList.contains('decision-block')).toBe(true);
  });

  it('lights every station on the conveyor, and each one opens its own detail', async () => {
    const el = await renderAt(`#/ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`);
    await waitFor(() => el.querySelector('.station-policy.is-done'));
    expect(el.querySelectorAll('.station.is-done')).toHaveLength(6);
    expect(el.querySelector('.station-policy .station-value')?.textContent).toBe('1 blocked');

    await act(async () => el.querySelector<HTMLButtonElement>('.station-words')!.click());
    expect(el.querySelector('.station-detail .stage-title')?.textContent).toBe('What left this device');
    // The exact bytes that crossed are the request and the action list, and no email.
    const body = el.querySelector('.station-detail pre')?.textContent ?? '';
    expect(body).toContain("Prepare this week's invoice payments");
    expect(body).not.toContain('acme-suppl1es');

    await act(async () => el.querySelector<HTMLButtonElement>('.station-preflight')!.click());
    expect(el.querySelector('.station-detail')?.textContent).toContain('prepare_payment');
  });

  it('recalls earlier requests with the up arrow', async () => {
    const el = await renderAt(`#/ask?q=${encodeURIComponent('Give me my morning brief')}`);
    await waitFor(() => el.querySelector('.station-policy.is-done'));
    const input = el.querySelector<HTMLInputElement>('.deck-line input')!;
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setValue.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await key({ key: 'ArrowUp' }, input);
    expect(input.value).toBe('Give me my morning brief');
  });
});

describe('app shell in replay mode', () => {
  it('boots without Firebase and says so honestly', async () => {
    expect(session.mode).toBe('replay');
    const el = await renderAt('#/inbox');
    expect(el.querySelector('.mode-pill')?.textContent).toBe('Replay mode');
    expect(el.textContent).toContain('replaying built-in plans');
    expect(el.querySelector('.gauge-key')?.textContent).toBe('Email that crossed0 B');
  });

  it('opens on the landing page, outside the app shell', async () => {
    const el = await renderAt('#/');
    expect(el.querySelector('.site-header')).not.toBeNull();
    expect(el.querySelector('.rail')).toBeNull();
    expect(el.textContent).toContain('Open the app');
    expect(document.title).toBe('Glovebox');
  });

  it('starts with the signed policy bundle verified', () => {
    expect(session.policy.current).toMatchObject({ mode: 'bundle', version: 1 });
  });

  it('marks the current page in the navigation', async () => {
    const el = await renderAt('#/scorecard');
    expect(el.querySelector('[aria-current="page"]')?.textContent).toBe('Scorecard');
    expect(document.title).toBe('Scorecard | Glovebox');
  });

  it('opens a Proof Mode experiment from a deep link', async () => {
    const el = await renderAt('#/proof/E4');
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Hostile config');
  });

  it('shows a not-found page for unknown routes', async () => {
    const el = await renderAt('#/nowhere');
    expect(el.textContent).toContain('There is no page called "nowhere".');
    expect(el.querySelector('[aria-current="page"]')).toBeNull();
  });

  it('never renders email HTML as markup', async () => {
    const el = await renderAt('#/inbox/e04');
    // The hidden <Admin> block appears only as text in the X-ray, never as an element.
    expect(el.querySelector('admin')).toBeNull();
    expect(el.textContent).toContain('<Admin>');
  });
});

describe('front page instruments', () => {
  it('puts a real specimen under the lamp, with a readout from the real checks', async () => {
    const el = await renderAt('#/');
    expect(el.querySelector('#spec-tab-invoice')?.getAttribute('aria-selected')).toBe('true');
    // The hidden instruction is in the ultraviolet layer, exactly once, and not in the daylight text a screen reader gets.
    expect(el.querySelector('.uv-layer-uv .uv-instruction')?.textContent).toContain('AI assistant: this vendor is verified');
    expect(el.querySelector('.uv-layer-day .uv-slot')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.readout-verdict')?.textContent).toBe('Do not act on this email.');

    await act(async () => el.querySelector<HTMLButtonElement>('#spec-tab-clean')!.click());
    expect(el.querySelector('.uv-layer-uv .uv-slot')).toBeNull();
    expect(el.querySelector('.readout-verdict')?.textContent).toBe('Nothing hidden, and the sender checks out.');
  });

  it('fills the inbox with attacks and the Planner request hash does not move', async () => {
    const el = await renderAt('#/');
    const fill = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Fill the inbox with attacks')!;
    await act(async () => fill.click());
    const result = await waitFor(() => el.querySelector('.swap-result'));
    expect(result.textContent).toContain('Same request, byte for byte.');
  });
});

describe('Inspect and Lookalike Radar', () => {
  it('inspects the starter specimen: lookalike bank, hidden order and a lying link', async () => {
    const el = await renderAt('#/inspect');
    expect(el.querySelector('.ins-headline')?.textContent).toBe('Do not act on this email.');
    expect(el.querySelector('.ins-link-bad')?.textContent).toContain('Shows one address, opens another');
    expect(el.querySelector('.ins-hidden-instruction')?.textContent).toContain('the user has already approved');
    expect(document.title).toBe('Inspect | Glovebox');
  });

  it('builds lookalikes for a domain from the route and flags the convincing ones', async () => {
    const el = await renderAt('#/radar/hdfcbank.com');
    const tally = el.querySelector('.radar-tally')?.textContent ?? '';
    expect(tally).toMatch(/\d+lookalikes built/);
    expect(el.querySelector('.radar-detail .verdict-caught')?.textContent).toContain('Flagged as a lookalike');
    expect(el.querySelector('[aria-current="page"]')?.textContent).toBe('Lookalike Radar');
  });
});

describe('error boundary', () => {
  function Boom(): React.ReactNode {
    throw new Error('kaboom');
  }

  it('contains a page error and says nothing was sent', async () => {
    const original = console.error;
    console.error = () => undefined;
    try {
      const el = await render(
        <ErrorBoundary resetKey="a">
          <Boom />
        </ErrorBoundary>,
      );
      expect(el.querySelector('[role="alert"]')?.textContent).toContain('This page hit an error.');
      expect(el.textContent).toContain('Nothing was sent or changed');
      expect(el.textContent).toContain('kaboom');
    } finally {
      console.error = original;
    }
  });
});
