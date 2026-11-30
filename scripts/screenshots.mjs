#!/usr/bin/env node
// Captures the README screenshots from a real production build.
//
//   npm run build && npx vite preview --port 4173 &
//   npm run screenshots
//
// Needs a local Chrome. Set CHROME_PATH if it is not at the usual location.
import { existsSync, mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = process.env.SCREENSHOT_BASE ?? 'http://localhost:4173/';
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!CHROME) throw new Error('Chrome not found. Set CHROME_PATH.');
mkdirSync(OUT, { recursive: true });

/**
 * Each shot: a route, an optional button to press (by its text), how long to
 * let it settle, an optional route to move to afterwards in the same session
 * (so its state carries over), and an optional element to scroll to the top.
 */
const SHOTS = [
  { name: 'landing', route: '', wait: 4500, height: 900 },
  { name: 'ask-trace', route: `ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`, wait: 2600, height: 1500 },
  { name: 'inbox-xray', route: 'inbox/e05', wait: 2000, height: 900 },
  { name: 'inspect', route: 'inspect', wait: 2200, height: 1500 },
  { name: 'lookalike-radar', route: 'radar/acmesupplies.example', wait: 2400, height: 1120 },
  { name: 'command-palette', route: 'inbox', keys: ['Control+k'], type: 'bank', wait: 500, height: 760 },
  { name: 'bec-shield', route: 'invoices', wait: 800, height: 1100 },
  { name: 'proof-hijacked-reader', route: 'proof/E1', press: 'Run the attack', wait: 800, height: 960 },
  { name: 'proof-inbox-swap', route: 'proof/E2', press: 'Swap the inbox', wait: 800, height: 760 },
  { name: 'proof-hostile-config', route: 'proof/E4', press: 'Try six hostile configs', wait: 1500, height: 760 },
  { name: 'proof-fuzzer', route: 'proof/E5', press: 'Run the fuzzer', wait: 6000, height: 640 },
  { name: 'judge', route: 'judge/hidden', wait: 1200, height: 1000 },
  { name: 'real-email', route: 'inspect', press: 'Run the whole agent on it', wait: 1500, then: 'Run', height: 1250, scroll: ['.judge-real', 0] },
  { name: 'demonstration', route: 'judge/demo', press: 'Run the complete demonstration', wait: 3500, height: 1250, scroll: ['.demo', 0] },
  { name: 'overview', route: 'inbox', wait: 1200, height: 1100 },
  { name: 'gateway', route: 'permissions', press: 'Run the tampering attacks', wait: 1500, height: 1150, scroll: ['.gw', 0] },
  { name: 'bec-investigation', route: 'invoices', wait: 1800, height: 1150, scroll: ['.decision-block', 0] },
  { name: 'judge-firewall', route: 'judge/hidden', press: 'Run', wait: 2600, height: 1500, scroll: ['.fw', 0] },
  { name: 'judge-review', route: 'judge/unauthorized', press: 'Run', wait: 2600, height: 1200, scroll: ['.rv', 0] },
  { name: 'receipt', route: 'judge/injection', press: 'Run', wait: 2600, then: 'Security receipt', height: 1300, scroll: ['.ev', 0] },
  { name: 'vectors', route: 'scorecard', press: 'Run the test vectors', wait: 2500, height: 1200, scroll: ['.vec', 0] },
  { name: 'attack-lab', route: 'lab/hidden', wait: 2400, height: 1500 },
  { name: 'attack-lab-evidence', route: 'lab/exfiltration', wait: 2000, height: 1300, scroll: ['.lab-step', 2] },
  { name: 'benchmark', route: 'scorecard', press: 'Run the benchmark', wait: 2500, height: 1320 },
  { name: 'scorecard', route: 'scorecard', press: 'Run both agents', wait: 2600, height: 1000, scroll: ['.score-head', 0] },
  { name: 'architecture', route: 'architecture/reader', wait: 800, height: 1000 },
  { name: 'permissions', route: `ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`, wait: 2600, next: 'permissions', height: 1720 },
  { name: 'security-log', route: 'lab/injection', wait: 2000, next: 'log', height: 1200 },
  { name: 'arena', route: 'arena', press: 'Send it to both agents', wait: 2000, height: 1100 },
  { name: 'status', route: 'status', height: 900 },
  { name: 'mobile-inbox-xray', route: 'inbox/e03', wait: 2000, width: 390, height: 844, mobile: true },
  { name: 'mobile-landing', route: '', wait: 2600, width: 390, height: 844, mobile: true },
  { name: 'mobile-attack-lab', route: 'lab/override', wait: 2400, width: 390, height: 844, mobile: true },
  { name: 'mobile-ask-trace', route: `ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`, wait: 2600, width: 390, height: 844, mobile: true },
];

// Pass names to take only those, e.g. `npm run screenshots -- judge receipt`.
const only = process.argv.slice(2);
const selected = only.length ? SHOTS.filter((s) => only.includes(s.name)) : SHOTS;
if (only.length && selected.length !== only.length) throw new Error(`Unknown shot: ${only.filter((n) => !SHOTS.some((s) => s.name === n)).join(', ')}`);

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const shot of selected) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: shot.width ?? 1440, height: shot.height, deviceScaleFactor: shot.mobile ? 3 : 2, isMobile: Boolean(shot.mobile), hasTouch: Boolean(shot.mobile) });
    await page.goto(`${BASE}#/${shot.route}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.cloud-brand, .site-header');
    for (const combo of shot.keys ?? []) {
      const [mod, key] = combo.split('+');
      await page.keyboard.down(mod);
      await page.keyboard.press(key);
      await page.keyboard.up(mod);
    }
    if (shot.type) {
      await new Promise((r) => setTimeout(r, 200));
      await page.keyboard.type(shot.type);
    }
    if (shot.press) {
      const pressed = await page.evaluate((text) => {
        const buttons = [...document.querySelectorAll('button')];
        const b = buttons.find((x) => x.textContent?.trim() === text) ?? buttons.find((x) => x.textContent?.includes(text));
        b?.click();
        return Boolean(b);
      }, shot.press);
      if (!pressed) throw new Error(`${shot.name}: no button "${shot.press}"`);
    }
    await new Promise((r) => setTimeout(r, shot.wait ?? 600));
    if (shot.then) {
      const pressed = await page.evaluate((text) => {
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
        b?.click();
        return Boolean(b);
      }, shot.then);
      if (!pressed) throw new Error(`${shot.name}: no button "${shot.then}"`);
      await new Promise((r) => setTimeout(r, 500));
    }
    if (shot.next) {
      await page.evaluate((r) => (window.location.hash = `#/${r}`), shot.next);
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (shot.scroll) {
      const [sel, index] = shot.scroll;
      const found = await page.evaluate((sel, index) => {
        const el = document.querySelectorAll(sel)[index];
        el?.scrollIntoView({ block: 'start' });
        // Clear anything pinned to the top of the page, such as the header.
        const pinned = [...document.querySelectorAll('body *')].filter((n) => {
          const p = getComputedStyle(n).position;
          return (p === 'sticky' || p === 'fixed') && n.getBoundingClientRect().top <= 1;
        });
        const cover = Math.max(0, ...pinned.map((n) => n.getBoundingClientRect().bottom));
        window.scrollBy(0, -(cover + 16));
        return Boolean(el);
      }, sel, index);
      if (!found) throw new Error(`${shot.name}: nothing matches ${sel}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    if (errors.length) throw new Error(`${shot.name}: ${errors.join('; ')}`);
    await page.screenshot({ path: `${OUT}${shot.name}.png` });
    console.log(`  saved docs/screenshots/${shot.name}.png`);
    await page.close();
  }
} finally {
  await browser.close();
}
