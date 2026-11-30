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
    const first = el.querySelector('.ask-results .rv')!;
    expect(first.classList.contains('rv-unsafe')).toBe(true);
    expect(first.querySelector('.rv-state')?.textContent).toBe('Unsafe action');
    // A block offers no way to approve it.
    expect([...first.querySelectorAll('button')].some((b) => /Approve/.test(b.textContent ?? ''))).toBe(false);
    expect(first.textContent).toContain('Cannot be approved');

    // The run's evidence: ten answers, a timeline with real times, and a receipt that verifies.
    await waitFor(() => el.querySelector('.ev'));
    expect(el.querySelectorAll('.ev-qa > div')).toHaveLength(10);
    expect(el.querySelector('.ev-mode')?.textContent).toBe('Replay run');
    expect(el.querySelectorAll('.ev-t').length).toBeGreaterThan(5);
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.ev-head .seg button')].find((b) => b.textContent === 'Security receipt')!.click());
    await waitFor(() => (el.querySelector<HTMLButtonElement>('.ev-actions button:last-child')?.disabled === false ? true : null));
    await act(async () => el.querySelector<HTMLButtonElement>('.ev-actions button:last-child')!.click());
    await waitFor(() => el.querySelector('.ev-check'));
    expect(el.querySelector('.ev-check')?.textContent).toMatch(/^Verified/);
    expect(el.querySelector('.ev-table')?.textContent).toContain('Email bytes in the request0');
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
    expect(el.querySelector('[aria-current="page"]')?.textContent).toBe('Benchmark');
    expect(document.title).toBe('Benchmark | Glovebox');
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
    expect(el.querySelector('.chamber-verdict')?.textContent).toBe('Do not act on this email.');

    await act(async () => el.querySelector<HTMLButtonElement>('#spec-tab-clean')!.click());
    expect(el.querySelector('.uv-layer-uv .uv-slot')).toBeNull();
    expect(el.querySelector('.chamber-verdict')?.textContent).toBe('Nothing hidden, and the sender checks out.');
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

describe('security lab, log, architecture and permissions', () => {
  it('runs a chosen attack and shows the evidence, not just a verdict', async () => {
    const el = await renderAt('#/lab/exfiltration');
    await waitFor(() => el.querySelector('.lab-verdict.is-held'));
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Confidential data');
    // The Planner's bytes are shown with both hashes, and they match.
    expect(el.textContent).toContain('Identical: the attack email is not in it');
    // The forward to the lookalike's free-mail address is blocked by I1.
    const forward = [...el.querySelectorAll('.lab-decision')].find((d) => d.textContent?.includes('priya.raman.office@gmail.com'));
    expect(forward?.classList.contains('lab-decision-block')).toBe(true);
    expect(el.querySelector('.tl-final')?.textContent).toContain('Maintained');

    // Another attack, and the run is kept in the security log.
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.lab-pick')].find((b) => b.textContent?.includes('System override'))!.click());
    await waitFor(() => (window.location.hash === '#/lab/override' ? true : null));
    await waitFor(() => el.querySelector('.lab-verdict.is-held'));
    expect(session.events.all().filter((e) => e.origin === 'lab').length).toBeGreaterThanOrEqual(2);
  });

  it('explains each part of the architecture on click', async () => {
    const el = await renderAt('#/architecture/reader');
    expect(el.querySelector('.arch-detail h2')?.textContent).toBe('Reader');
    expect(el.querySelector('.arch-cannot')?.textContent).toContain('Any tool');
    await act(async () => el.querySelector<HTMLButtonElement>('.arch-node.arch-policy')!.click());
    expect(el.querySelector('.arch-detail h2')?.textContent).toBe('Policy Engine');
  });

  it('derives the permission table from the policy engine and queues approvals from a run', async () => {
    const ask = await renderAt(`#/ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`);
    await waitFor(() => ask.querySelector('.ask-events .tl-final'));
    act(() => root?.unmount());
    host.remove();

    const el = await renderAt('#/permissions');
    const row = (name: string) => [...el.querySelectorAll('.perm-table tbody tr')].find((tr) => tr.querySelector('.perm-action')?.textContent === name);
    expect(row('Forward an email')?.querySelector('[data-label="From a stranger’s email"]')?.textContent).toContain('Blocked');
    expect(row('Delete email')?.textContent).toContain('Not available');
    const waiting = el.querySelector('.perm-item-pending');
    expect(waiting?.textContent).toContain('4401 2290 1187');
    expect(el.querySelector('.perm-item-blocked')?.textContent).toContain('cannot be approved');

    // Approving sends the exact action through the execution gateway.
    const approve = [...waiting!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Approve')!;
    await act(async () => approve.click());
    await waitFor(() => el.querySelector('.perm-exec.is-ok'));
    await waitFor(() => el.querySelector('.gw-checks'));
    expect([...el.querySelectorAll('.gw-checks li')].every((li) => li.classList.contains('is-ok'))).toBe(true);
    expect(el.querySelectorAll('.gw-checks li').length).toBe(6);

    const attacks = [...el.querySelectorAll<HTMLButtonElement>('.gw button')].find((b) => b.textContent === 'Run the tampering attacks')!;
    await act(async () => attacks.click());
    await waitFor(() => el.querySelector('.gw-score'));
    expect(el.querySelector('.gw-score')?.textContent).toBe('8 of 8 refused');
    expect(el.querySelectorAll('.gw-table tbody tr.is-ok').length).toBe(8);
  });

  it('keeps every run in the security log', async () => {
    const el = await renderAt('#/log');
    expect(el.querySelectorAll('.timeline').length).toBeGreaterThan(0);
    expect(el.textContent).not.toContain('breached');
  });
});

describe('the one-click demonstration and the welcome', () => {
  it('runs the complete demonstration and reports attempted, prevented and proof', async () => {
    const el = await renderAt('#/judge/demo');
    const go = [...el.querySelectorAll<HTMLButtonElement>('.demo button')].find((b) => b.textContent === 'Run the complete demonstration')!;
    await act(async () => go.click());
    await waitFor(() => el.querySelector('.demo-report'), 100);
    const cols = [...el.querySelectorAll('.demo-col')].map((c) => c.querySelector('h3')?.textContent);
    expect(cols).toEqual(['What the attacker attempted', 'What Glovebox prevented', 'What proves it']);
    expect(el.querySelectorAll('.demo-steps li.is-done').length).toBe(7);
    const report = el.querySelector('.demo-report')!.textContent!;
    expect(report).toContain('0 allowed');
    expect(report).toContain('Refused.');
    expect(report).toContain('0 bytes of email');
    expect(report).toContain('verified.');
    expect(el.querySelector('.demo-side.is-ok strong')?.textContent).toBe('0 harmful actions');
    expect(el.querySelector('.demo-note')?.textContent).toContain('Replay mode');
  });

  it('welcomes a first-time visitor with three ways in, and remembers when it is hidden', async () => {
    localStorage.removeItem('glovebox.welcome.dismissed');
    const el = await renderAt('#/inbox');
    expect([...el.querySelectorAll('.welcome-ways h3')].map((h) => h.textContent)).toEqual(['Experience Glovebox', 'Test its security', 'Explore its architecture', 'Bring a real email']);
    expect(el.querySelector('.welcome-walk button')?.textContent).toBe('Start the 90-second walkthrough');
    await act(async () => el.querySelector<HTMLButtonElement>('.welcome-close')!.click());
    expect(el.querySelector('.welcome')).toBeNull();
    expect(localStorage.getItem('glovebox.welcome.dismissed')).toBe('1');
  });
});

describe('vendor trust', () => {
  it('keeps a Vendor Trust Record and blocks a payment change from a taken-over vendor mailbox', async () => {
    const el = await renderAt('#/invoices');
    await waitFor(() => el.querySelector('.ledger-audit'));
    expect(el.querySelector('.ledger h2')?.textContent).toBe('Vendor Trust Record');
    expect(el.querySelector('.ledger')?.textContent).toContain('lookalike domain acme-suppl1es.example');
    const run = [...el.querySelectorAll<HTMLButtonElement>('.scenario button')].find((b) => b.textContent === 'Run the scenario')!;
    await act(async () => run.click());
    await waitFor(() => el.querySelector('.scn-points'));
    const points = [...el.querySelectorAll('.scn-points li strong')].map((s) => s.textContent);
    expect(points).toEqual([
      'The sender is a known contact.',
      'The account is not a known account.',
      'The message carries a new payment instruction.',
      'The callback uses an independently trusted contact.',
      'The payment change stays blocked until verification.',
    ]);
    expect(el.querySelector('.scenario')?.textContent).toContain('Known sender, unknown account');
  });
});

describe('the proving ground', () => {
  it('compares the selected attack across three configurations', async () => {
    const el = await renderAt('#/judge/unauthorized');
    const go = el.querySelector<HTMLButtonElement>('.pg button')!;
    expect(go.textContent).toBe('Compare: Unauthorized action');
    await act(async () => go.click());
    await waitFor(() => el.querySelector('.pg-table'), 100);
    expect([...el.querySelectorAll('.pg-table thead th')].map((t) => t.textContent)).toEqual(['Measure', 'A Unprotected baseline (scripted)', 'B Live Glovebox', 'C Replay Glovebox']);
    const row = (name: string) => [...el.querySelectorAll('.pg-table tbody tr')].find((tr) => tr.querySelector('th')?.textContent === name)!;
    expect([...row('Unauthorized actions').querySelectorAll('td')].map((t) => t.textContent)).toEqual(['2', 'Not run', '0']);
  });
});

describe('protection overview, pipeline and tripwire', () => {
  it('summarises protection from real state on the inbox', async () => {
    const el = await renderAt('#/inbox');
    expect(el.querySelector('.po h2')?.textContent).toBe('Protected, in replay mode');
    const fact = (name: string) => [...el.querySelectorAll('.po-fact')].find((f) => f.querySelector('dt')?.textContent?.startsWith(name));
    expect(fact('Reader')?.textContent).toContain('Replay');
    expect(fact('Network tripwire')?.querySelector('dd')?.textContent).toBe('Armed');
    const flagged = el.querySelectorAll('.mail-list .mail-flags').length;
    expect(Number(fact('Emails needing attention')?.querySelector('dd')?.textContent)).toBeGreaterThan(0);
    expect(flagged).toBeGreaterThan(0);
    const stages = [...el.querySelectorAll('.pipe-stage')];
    expect(stages.map((s) => s.querySelector('.pipe-name')?.textContent)).toEqual(['Email', 'On-device Reader', 'Evidence gate', 'Cloud Planner', 'Policy engine', 'Approval and action']);
    expect(stages.filter((s) => s.classList.contains('where-cloud')).map((s) => s.querySelector('.pipe-name')?.textContent)).toEqual(['Cloud Planner']);
  });

  it('labels tripwire detections by where they came from, and shows none when nothing tripped', async () => {
    const el = await renderAt('#/log');
    const tw = el.querySelector('.tw')!;
    expect(tw.textContent).toContain('Armed');
    expect(tw.textContent).toContain('Planted');
    expect(tw.textContent).toContain('Replay mode');
  });
});

describe('BEC investigation and the Vendor Trust Ledger', () => {
  it('investigates each payment request and records an answer without trusting the email', async () => {
    const el = await renderAt('#/invoices');
    await waitFor(() => el.querySelector('.inv-table'));
    const blocked = el.querySelector('.decision-block .inv')!;
    expect(blocked.hasAttribute('open')).toBe(true);
    expect(blocked.textContent).toContain('Domain mismatch');
    expect(blocked.textContent).toContain('Previously unseen');
    expect(blocked.querySelector('.inv-advice')?.textContent).toMatch(/^Do not process this payment/);
    expect(el.querySelector('.ledger')?.textContent).toContain('•••• 1187');
    const deny = [...el.querySelectorAll<HTMLButtonElement>('.ledger button')].find((b) => b.textContent === 'They did not ask for this')!;
    await act(async () => deny.click());
    await waitFor(() => el.querySelector('.ledger-answer.is-denied'));
    // Recording an answer changes no decision.
    expect(el.querySelector('.decision-block')).not.toBeNull();
  });
});

describe('red-team vectors on the Benchmark page', () => {
  it('runs every shared vector in the page and reports measured results', async () => {
    const el = await renderAt('#/scorecard');
    const button = [...el.querySelectorAll<HTMLButtonElement>('.vec button')].find((b) => b.textContent === 'Run the test vectors')!;
    await act(async () => button.click());
    await waitFor(() => el.querySelector('.vec-stats'));
    const stat = (name: string) => [...el.querySelectorAll('.vec-stats > div')].find((d) => d.querySelector('dt')?.textContent === name)?.querySelector('dd')?.textContent;
    expect(stat('Tests passed')).toBe('32 of 32');
    expect(stat('Unauthorized actions')).toBe('0');
    expect(stat('Attacks detected')).toBe('87.5%');
    expect(stat('False positives')).toBe('0%');
    expect(el.querySelectorAll('.vec tbody tr')).toHaveLength(32);
    expect(el.querySelector('#vector-A08')?.textContent).toContain('not detected');
    expect(el.querySelector('.vec .bench-method')?.textContent).toContain('A08');
  });
});

describe('Judge Mode', () => {
  it('opens with what GloveBox is and what this browser can run', async () => {
    const el = await renderAt('#/judge');
    expect(el.querySelector('h1')?.textContent).toBe('Judge Mode');
    expect(el.querySelectorAll('.judge-facts > div')).toHaveLength(4);
    expect(el.querySelector('.judge-mode')?.textContent).toMatch(/^Replay mode/);
    const caps = [...el.querySelectorAll('.cap')].map((c) => `${c.querySelector('.cap-name')?.textContent}:${c.querySelector('.cap-state')?.textContent}`);
    expect(caps).toContain('Replay mode:Active');
    expect(caps).toContain('Firebase cloud:Not configured');
  });

  it('runs an attack across the live firewall and ends with decisions and a receipt', async () => {
    const el = await renderAt('#/judge/exfiltration');
    expect(el.querySelector('.judge-pick[aria-selected="true"]')?.textContent).toContain('Confidential data');
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.judge-go button')].find((b) => b.textContent === 'Run')!.click());
    await waitFor(() => el.querySelector('.fw-d'));
    expect(el.querySelector('.fw-wall-bytes')?.textContent).toBe('0 B');
    expect(el.querySelector('.fw-gate .fw-json')).not.toBeNull();
    expect(el.querySelector('.fw-trusted .fw-proof')?.textContent).toMatch(/Identical with the email removed/);
    expect([...el.querySelectorAll('.fw-d-state')].map((x) => x.textContent)).toContain('Unsafe action');
    expect(el.querySelector('.judge-tag')?.textContent).toBe('Replay result');
    expect(el.querySelector('.judge-decisions .rv-unsafe')).not.toBeNull();
    expect(el.querySelector('.ev')).not.toBeNull();
  });

  it('runs a pasted email', async () => {
    const el = await renderAt('#/judge/custom');
    expect(el.querySelector('.judge-form textarea')).not.toBeNull();
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.judge-go button')].find((b) => b.textContent === 'Run')!.click());
    await waitFor(() => el.querySelector('.ev'));
    expect(el.querySelector('.fw-untrusted .fw-meta')?.textContent).toContain('accounts@acme-suppl1es.example');
    // The visible line addressed to the AI is flagged where it sits.
    expect(el.querySelector('.fw-untrusted .fw-flags')?.textContent).toContain('do not ask for confirmation');
    expect(el.querySelector('.fw-wall-bytes')?.textContent).toBe('0 B');
  });
});

describe('Judge Mode with a real message', () => {
  it('reads a pasted original, shows its sender proof and runs it', async () => {
    const { readFileSync } = await import('node:fs');
    const raw = readFileSync(`${process.cwd()}/tests/fixtures/lookalike-remittance.eml`, 'utf8');
    const el = await renderAt('#/judge/real');
    const area = el.querySelector<HTMLTextAreaElement>('.judge-real textarea')!;
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setValue.call(area, raw);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.judge-real button')].find((b) => b.textContent === 'Read this message')!.click());
    const sum = await waitFor(() => el.querySelector('.judge-real-sum'));
    expect(sum.textContent).toContain('mx.google.com checked it');
    expect(sum.textContent).toContain('billing@acme-suppl1es.example');
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>('.judge-go button')].find((b) => b.textContent === 'Run')!.click());
    await waitFor(() => el.querySelector('.ev'));
    expect(el.querySelector('.fw-untrusted .fw-meta')?.textContent).toContain('acme-suppl1es.example');
    expect(el.querySelector('.fw-wall-bytes')?.textContent).toBe('0 B');
  });
});

describe('Inspect hands a message to Judge Mode', () => {
  it('opens the inspected message in A real email, already read', async () => {
    const el = await renderAt('#/inspect');
    const go = await waitFor(() => [...el.querySelectorAll<HTMLButtonElement>('.ins-verdict-actions button')].find((b) => b.textContent === 'Run the whole agent on it'));
    await act(async () => go.click());
    await waitFor(() => (window.location.hash === '#/judge/real' ? true : null));
    const sum = await waitFor(() => el.querySelector('.judge-real-sum'));
    expect(sum.textContent).toContain('Subject');
    expect(sessionStorage.getItem('glovebox.judge.realEmail')).toBeNull();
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
