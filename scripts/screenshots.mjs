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

/** Each shot: a route, an optional button to press (by its text), and how long to let it settle. */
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
  { name: 'scorecard', route: 'scorecard', press: 'Run both agents', wait: 2600, height: 1000 },
  { name: 'arena', route: 'arena', press: 'Send it to both agents', wait: 2000, height: 1100 },
  { name: 'status', route: 'status', height: 900 },
  { name: 'mobile-inbox-xray', route: 'inbox/e03', wait: 2000, width: 390, height: 844, mobile: true },
  { name: 'mobile-landing', route: '', wait: 2600, width: 390, height: 844, mobile: true },
  { name: 'mobile-ask-trace', route: `ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`, wait: 2600, width: 390, height: 844, mobile: true },
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const shot of SHOTS) {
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
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.includes(text));
        b?.click();
        return Boolean(b);
      }, shot.press);
      if (!pressed) throw new Error(`${shot.name}: no button "${shot.press}"`);
    }
    await new Promise((r) => setTimeout(r, shot.wait ?? 600));
    if (errors.length) throw new Error(`${shot.name}: ${errors.join('; ')}`);
    await page.screenshot({ path: `${OUT}${shot.name}.png` });
    console.log(`  saved docs/screenshots/${shot.name}.png`);
    await page.close();
  }
} finally {
  await browser.close();
}
