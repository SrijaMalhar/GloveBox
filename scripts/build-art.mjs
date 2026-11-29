// Builds the images in public/ from their sources in art/.
//
// An SVG shown through <img> (and on GitHub) cannot load web fonts from the
// page, so the architecture diagram would fall back to whatever sans-serif
// the viewer has. This script subsets IBM Plex down to the characters the
// diagram actually uses and embeds them, which keeps it small (about 30 KB)
// and identical everywhere.
//
//   npm run art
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

await buildDiagram('architecture.svg');
