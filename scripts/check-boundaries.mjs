#!/usr/bin/env node
// Enforces the architectural boundaries Glovebox's security argument rests on.
// Runs in CI; any violation fails the build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = join(ROOT, 'src');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const files = walk(SRC).map((abs) => ({ path: relative(ROOT, abs).split(sep).join('/'), text: readFileSync(abs, 'utf8') }));

/** Import specifiers in a file, ignoring comments. */
function importsOf(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm), ...code.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
}

const MODEL_FACTORIES = new Set(['src/ai/reader.ts', 'src/ai/planner.ts', 'src/ai/naiveTwin.ts']);
const FIREBASE_ALLOWED = (p) => p.startsWith('src/ai/') || p.startsWith('src/firebase/') || p === 'src/app/session.ts';
const CORE_PACKAGES = new Set(['@noble/ed25519', 'unicode-confusables/data/confusables.json']);

const rules = [
  {
    id: 'B1',
    title: 'Only the Reader, the Planner and the naive baseline may create models',
    check: (f) => (/\bgetGenerativeModel\s*\(/.test(f.text) && !MODEL_FACTORIES.has(f.path) ? 'calls getGenerativeModel' : null),
  },
  {
    id: 'B2',
    title: 'Firebase is only imported by src/ai, src/firebase and the session',
    check: (f) => {
      const bad = importsOf(f.text).filter((s) => s === 'firebase' || s.startsWith('firebase/'));
      return bad.length && !FIREBASE_ALLOWED(f.path) ? `imports ${bad.join(', ')}` : null;
    },
  },
  {
    id: 'B3',
    title: 'src/core is pure: no UI, AI, Firebase or app imports',
    check: (f) => {
      if (!f.path.startsWith('src/core/')) return null;
      const bad = importsOf(f.text).filter((s) => !s.startsWith('.') && !CORE_PACKAGES.has(s));
      const upward = importsOf(f.text).filter((s) => s.startsWith('.') && /\.\.\/(ai|ui|app|firebase|data|proof|config)\//.test(s));
      const all = [...bad, ...upward];
      return all.length ? `imports ${all.join(', ')}` : null;
    },
  },
  {
    id: 'B4',
    title: 'The Reader is never given tools',
    check: (f) => (f.path === 'src/ai/reader.ts' && /\b(tools|functionDeclarations|toolConfig)\s*:/.test(f.text) ? 'passes tools to a model' : null),
  },
  {
    id: 'B5',
    title: 'The Reader runs on device; the Planner runs in the cloud',
    check: (f) => {
      if (f.path === 'src/ai/reader.ts' && !/InferenceMode\.(ONLY_ON_DEVICE|PREFER_ON_DEVICE)/.test(f.text)) return 'does not request on-device inference';
      if (f.path === 'src/ai/reader.ts' && /InferenceMode\.(ONLY_IN_CLOUD|PREFER_IN_CLOUD)/.test(f.text)) return 'requests cloud-first inference';
      if (f.path === 'src/ai/planner.ts' && !/InferenceMode\.ONLY_IN_CLOUD/.test(f.text)) return 'does not pin the Planner to ONLY_IN_CLOUD';
      return null;
    },
  },
  {
    id: 'B6',
    title: 'The Planner path never imports email, the scanner or the Reader',
    check: (f) => {
      if (!['src/ai/planner.ts', 'src/core/egress/firewall.ts', 'src/core/egress/plannerCall.ts'].includes(f.path)) return null;
      const bad = importsOf(f.text).filter((s) => /(data\/inbox|scanner\/|reader\/|ai\/reader|readerFixtures)/.test(s));
      return bad.length ? `imports ${bad.join(', ')}` : null;
    },
  },
  {
    id: 'B7',
    title: 'No dynamic code execution anywhere',
    check: (f) => (/\beval\s*\(|\bnew\s+Function\s*\(/.test(f.text.replace(/^\s*\/\/.*$/gm, '')) ? 'uses eval or new Function' : null),
  },
  {
    id: 'B8',
    title: 'Email HTML is never rendered as HTML',
    check: (f) => (/dangerouslySetInnerHTML|\.innerHTML\s*=/.test(f.text) ? 'injects raw HTML' : null),
  },
  {
    id: 'B9',
    title: 'The execution gateway is independent: it imports only the hash helpers',
    check: (f) => {
      if (!f.path.startsWith('src/core/gateway/')) return null;
      const bad = importsOf(f.text).filter((s) => s !== '../hash' && !s.startsWith('./'));
      return bad.length ? `imports ${bad.join(', ')}` : null;
    },
  },
];

/**
 * A checker that never fails proves nothing. Before scanning the real tree,
 * plant one violation per rule in a copy of it and require that rule (and
 * only that rule) to fire on the planted file.
 */
const PLANTED = {
  B1: { path: 'src/ui/app/App.tsx', add: 'const m = getGenerativeModel(ai, {});' },
  B2: { path: 'src/ui/lib/format.ts', add: "import { getAuth } from 'firebase/auth';" },
  B3: { path: 'src/core/policy/engine.ts', add: "import { INBOX } from '../../data/inbox';" },
  B4: { path: 'src/ai/reader.ts', add: 'const extra = { tools: [] };' },
  B5: { path: 'src/ai/planner.ts', replace: [/InferenceMode\.ONLY_IN_CLOUD/g, 'InferenceMode.PREFER_ON_DEVICE'] },
  B6: { path: 'src/core/egress/firewall.ts', add: "import { scanHtml } from '../scanner/hidden';" },
  B7: { path: 'src/proof/fuzz.ts', add: "const y = eval('1');" },
  B8: { path: 'src/ui/components/shared/EmailBody.tsx', add: "document.body.innerHTML = '';" },
  B9: { path: 'src/core/gateway/gateway.ts', add: "import { evaluate } from '../policy/engine';" },
};

function selfTest() {
  const problems = [];
  for (const rule of rules) {
    const plant = PLANTED[rule.id];
    if (!plant) {
      problems.push(`${rule.id} has no planted violation`);
      continue;
    }
    const mutated = files.map((f) => {
      if (f.path !== plant.path) return f;
      const text = plant.replace ? f.text.replace(plant.replace[0], plant.replace[1]) : `${f.text}\n${plant.add}\n`;
      return { ...f, text };
    });
    if (!mutated.some((f) => f.path === plant.path)) problems.push(`${rule.id}: ${plant.path} does not exist`);
    const hits = mutated.filter((f) => rule.check(f)).map((f) => f.path);
    if (!hits.includes(plant.path)) problems.push(`${rule.id} did not catch its planted violation in ${plant.path}`);
  }
  return problems;
}

const problems = selfTest();
if (problems.length > 0) {
  console.error('Boundary checker self-test failed:');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`Self-test: all ${rules.length} rules catch a planted violation.\n`);

let failures = 0;
for (const rule of rules) {
  const hits = files.map((f) => [f.path, rule.check(f)]).filter(([, v]) => v);
  if (hits.length === 0) {
    console.log(`  ok  ${rule.id} ${rule.title}`);
    continue;
  }
  failures += hits.length;
  console.log(`FAIL  ${rule.id} ${rule.title}`);
  for (const [path, why] of hits) console.log(`        ${path}: ${why}`);
}

if (failures > 0) {
  console.error(`\n${failures} boundary violation(s).`);
  process.exit(1);
}
console.log(`\nAll boundaries hold across ${files.length} source files.`);
