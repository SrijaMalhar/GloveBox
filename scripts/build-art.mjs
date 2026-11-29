// Builds the images in public/ from their sources in art/.
//
// An SVG shown through <img> (and on GitHub) cannot load web fonts from the
// page, so the architecture diagram would fall back to whatever sans-serif
// the viewer has. This script subsets IBM Plex down to the characters the
// diagram actually uses and embeds them, which keeps it small (about 40 KB)
// and identical everywhere.
//
// It also renders the social preview card and the home-screen icon from
// art/og.html and art/icon.html with a local Chrome, if one is found.
//
//   npm run art
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);

const FONTS = [
  { family: 'IBM Plex Sans', weight: 400, file: '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2' },
  { family: 'IBM Plex Sans', weight: 600, file: '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2' },
  { family: 'IBM Plex Mono', weight: 400, file: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2' },
];

/** Every character that appears inside a <text> element, entities decoded. */
function textCharacters(svg) {
  const chunks = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1]);
  const plain = chunks
    .join(' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  return [...new Set(plain)].sort().join('');
}

async function fontFaces(chars) {
  const faces = [];
  for (const font of FONTS) {
    const source = await readFile(require.resolve(font.file));
    const subset = await subsetFont(source, chars, { targetFormat: 'woff2' });
    faces.push(
      `@font-face { font-family: '${font.family}'; font-weight: ${font.weight}; ` +
        `src: url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2'); }`,
    );
  }
  return faces.join('\n      ');
}

async function buildDiagram(name) {
  const source = await readFile(new URL(`../art/${name}`, import.meta.url), 'utf8');
  if (!source.includes('/*@fonts@*/')) throw new Error(`${name}: missing the /*@fonts@*/ marker`);
  const svg = source.replace('/*@fonts@*/', await fontFaces(textCharacters(source)));
  await writeFile(new URL(`../public/${name}`, import.meta.url), svg);
  console.log(`public/${name}: ${(svg.length / 1024).toFixed(1)} KB`);
}

// The PNGs are rendered once, so they can carry the full fonts, including the 500 weight used for headlines.
const PNG_FONTS = [...FONTS, { family: 'IBM Plex Sans', weight: 500, file: '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2' }];

async function fontCss() {
  return (await Promise.all(PNG_FONTS.map(async (font) => {
    const data = await readFile(require.resolve(font.file));
    return `@font-face { font-family: '${font.family}'; font-weight: ${font.weight}; src: url(data:font/woff2;base64,${data.toString('base64')}) format('woff2'); }`;
  }))).join('\n');
}

async function renderPngs() {
  const chrome = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  if (!chrome) {
    console.log('Chrome not found (set CHROME_PATH): skipped og.png and apple-touch-icon.png');
    return;
  }
  const { default: puppeteer } = await import('puppeteer-core');
  const mitt = (await readFile(new URL('../public/mitt.svg', import.meta.url))).toString('base64');
  const fonts = await fontCss();
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
  try {
    for (const { source, out, width, height } of [
      { source: 'og.html', out: 'og.png', width: 1200, height: 630 },
      { source: 'icon.html', out: 'apple-touch-icon.png', width: 180, height: 180 },
    ]) {
      const html = (await readFile(new URL(`../art/${source}`, import.meta.url), 'utf8')).replace('/*@fonts@*/', fonts).replaceAll('@mitt@', `data:image/svg+xml;base64,${mitt}`);
      const page = await browser.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: new URL(`../public/${out}`, import.meta.url).pathname });
      console.log(`public/${out}: ${width}x${height}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

await buildDiagram('architecture.svg');
await renderPngs();
