#!/usr/bin/env node
// Captures the product shots used on the landing page, as WebP at 1x and 2x,
// from a real production build. Each shot is one element of the running app.
//
//   npm run build && npx vite preview --port 4173 &
//   npm run shots:landing
import { existsSync, mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = process.env.SCREENSHOT_BASE ?? 'http://localhost:4173/';
const OUT = new URL('../public/shots/', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!CHROME) throw new Error('Chrome not found. Set CHROME_PATH.');
mkdirSync(OUT, { recursive: true });

const ASK = `ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`;
/** route, the element to capture, optional button or keys, settle time, and a maximum height in CSS pixels. */
const SHOTS = [
  { name: 'trace', route: ASK, selector: '.conveyor-wrap', wait: 2600, maxHeight: 760 },
  { name: 'xray', route: 'inbox/e05', selector: '.msg-window', wait: 2600 },
  { name: 'bec', route: 'invoices', selector: '.history-card', wait: 1000 },
  { name: 'scorecard', route: 'scorecard', press: 'Run both agents', selector: '.board', wait: 2600, maxHeight: 700 },
  { name: 'palette', route: 'inbox', keys: true, type: 'bank', selector: '.palette', wait: 500 },
  { name: 'arena', route: 'arena', press: 'Send it to both agents', selector: '.attack-path', wait: 2000 },
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const scale of [1, 2]) {
    for (const shot of SHOTS) {
      const page = await browser.newPage();
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
      await page.setViewport({ width: 1280, height: 1000, deviceScaleFactor: scale });
      await page.goto(`${BASE}#/${shot.route}`, { waitUntil: 'networkidle0' });
      await page.waitForSelector('.cloud-brand');
      if (shot.keys) {
        await page.keyboard.down('Control');
        await page.keyboard.press('k');
        await page.keyboard.up('Control');
        await new Promise((r) => setTimeout(r, 200));
        await page.keyboard.type(shot.type);
      }
      if (shot.press) {
        await page.evaluate((text) => [...document.querySelectorAll('button')].find((x) => x.textContent?.includes(text))?.click(), shot.press);
      }
      await new Promise((r) => setTimeout(r, shot.wait));
      // Document coordinates, so the clip is right however far down the element sits.
      const box = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
      }, shot.selector);
      if (!box) throw new Error(`${shot.name}: no element ${shot.selector}`);
      const clip = { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, shot.maxHeight ?? box.height) };
      const file = `${OUT}${shot.name}${scale === 2 ? '@2x' : ''}.webp`;
      await page.screenshot({ path: file, type: 'webp', quality: 82, clip, captureBeyondViewport: true });
      console.log(`  ${shot.name}${scale === 2 ? '@2x' : ''}.webp  ${Math.round(clip.width)}x${Math.round(clip.height)}`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
