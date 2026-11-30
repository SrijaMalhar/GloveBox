#!/usr/bin/env node
// Fails if anything private reaches the built site. The Firebase web config
// is public by design and is allowed; private keys, service accounts and the
// policy signing key are not.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a PEM private key'],
  [/"private_key"\s*:/, 'a service account private_key field'],
  [/"type"\s*:\s*"service_account"/, 'a service account file'],
  [/"client_email"\s*:\s*"[^"]+\.iam\.gserviceaccount\.com"/, 'a service account email'],
  [/\bAIza[0-9A-Za-z_-]{35}\b[^\n]{0,40}\bsecret/i, 'an API key labelled as secret'],
];

if (!existsSync(DIST)) {
  console.error(`No ${DIST} directory. Run the build first.`);
  process.exit(2);
}

// The policy signing key, if one exists locally, must never appear in the bundle.
const privateKeys = existsSync('.keys') ? readdirSync('.keys').map((f) => readFileSync(join('.keys', f), 'utf8').trim()).filter((k) => k.length >= 32) : [];

const files = [];
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|json|txt|map|css|svg|webmanifest)$/.test(f)) files.push(p);
  }
};
walk(DIST);

const problems = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [re, what] of PATTERNS) if (re.test(text)) problems.push(`${file}: ${what}`);
  for (const k of privateKeys) if (text.includes(k)) problems.push(`${file}: the local policy signing key`);
}

if (problems.length) {
  console.error('Private material found in the build:\n' + problems.map((p) => `  ${p}`).join('\n'));
  process.exit(1);
}
console.log(`No private keys or service accounts in ${files.length} built files.`);
