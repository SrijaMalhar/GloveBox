# Development

Everything needed to run, change and ship Glovebox. For how the system fits together, read [ARCHITECTURE.md](ARCHITECTURE.md) first.

## Contents

- [Prerequisites](#prerequisites)
- [Run it](#run-it)
- [Scripts](#scripts)
- [Replay mode and live mode](#replay-mode-and-live-mode)
- [Run it live](#run-it-live)
- [Policy signing](#policy-signing)
- [Project structure](#project-structure)
- [Common changes](#common-changes)
- [Conventions](#conventions)
- [Deploy](#deploy)
- [Screenshots](#screenshots)

## Prerequisites

- Node.js 22 or newer (CI uses 24)
- Desktop Chrome with Gemini Nano for on-device inference in live mode. Any modern browser works in replay mode.

## Run it

```bash
git clone https://github.com/SrijaMalhar/GloveBox.git
cd GloveBox
npm ci
npm run dev          # http://localhost:5173
```

```
  VITE v8.4.0  ready in 168 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Strict TypeScript with `noUncheckedIndexedAccess` |
| `npm run check:boundaries` | The eight architecture rules, after proving each one fires on a planted violation |
| `npm test` | Every Vitest suite, including the 10,000-case fuzzer |
| `npm run test:watch` | Vitest in watch mode |
| `npm run fuzz` | Just the fuzzer |
| `npm run ci` | Typecheck, boundaries, tests and build: exactly what CI runs |
| `npm run policy:keygen` | Generate a policy signing key pair |
| `npm run policy:sign` | Sign a policy bundle |
| `npm run screenshots` | Capture the README screenshots from a production build |
| `npm run art` | Rebuild the architecture diagram with its fonts embedded |

## Replay mode and live mode

With no Firebase configuration, the app runs in **replay mode**: the Reader uses recorded outputs for the demo inbox and a rule-based reader for anything else, the Planner uses built-in plans, and the baseline is scripted. The frame says so. Every security mechanism (provenance, the X-ray, evidence checks, the interpreter, the policy, Proof Mode, the Attack Lab and the benchmark) runs the same code in both modes. See [ADR 006](DECISIONS/006-replay-mode-by-default.md).

## Run it live

1. Create a Firebase project, open **AI Services > AI Logic**, and choose the Gemini Developer API.
2. Register a web app and copy its config into `.env.local` using the names in [`.env.example`](../.env.example).
3. Create a reCAPTCHA Enterprise key and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. For local development, set `VITE_APPCHECK_DEBUG=true` and register the debug token printed in the console.
4. Publish `remoteconfig.template.json` and deploy `firestore.rules`.
5. Open the app in desktop Chrome, go to **Status**, and press **Prepare Gemini Nano**.

## Policy signing

The demo ships with a signing key so the bundle verifies out of the box. For your own deployment, generate a key, keep the private half offline, and re-sign:

```bash
npm run policy:keygen -- --force
npm run policy:sign -- policy/bundle.v1.json src/data/policyBundle.signed.json
```

The private key is written to `.keys/`, which git ignores, and the public key to `src/config/policyKeys.ts`. Publish the signed JSON as the `policy_bundle` Remote Config parameter. Bundles may only contain `ask` or `block` rules; see [ADR 004](DECISIONS/004-signed-tighten-only-policy-bundles.md).

## Project structure

```
src/
  core/                 Pure security core. No UI, AI or Firebase imports (rule B3)
    provenance/         Authentication-Results, punycode, confusables, lookalikes, trust tiers, bank drift
    scanner/            The X-ray: CSS visibility, WCAG contrast, Unicode smuggling, instruction detection
    plan/               Plan IR, the structured-output wire format, preflight
    policy/             Lattice, core rules I1 to I4, signed extensions, bundle verification and store
    interpreter/        Deterministic plan execution with provenance labels
    egress/             Tainted-type firewall, Planner request builder, egress audit
    reader/             Reader port, tripwire canary, two-run consensus
    proof/              The independent oracle
    evidence.ts         Quote location and value verification
  ai/                   The only code that creates models: Reader, Planner, naive baseline, rule-based Reader
  firebase/             App Check, Remote Config, Firestore
  app/                  Session, world, firewall log, run trace, security events, permissions, approvals
  proof/                Proof Mode experiments, fuzzer, Attack Lab, adversarial benchmark, scorecard, Arena
  data/                 Demo inbox, contacts, payment history, recorded Reader outputs, built-in plans
  ui/
    app/                App routes, the frame (cloud strip, firewall wall, rail, tab bar)
    features/           One folder per page: inbox, ask, lab, scorecard, architecture, permissions, log, ...
    components/         Shared pieces: UV lamp, event timeline, sender dossier, command palette, icons
    hooks/, lib/        Session hook, small helpers
    styles/             Design tokens and base styles
tests/                  Vitest suites, including tests/fuzz
scripts/                Boundary checker, policy key tool, diagram build, screenshot capture
art/                    Source of the architecture diagram
policy/                 Unsigned policy bundle source
docs/                   Architecture, decisions, testing, benchmarks, attacks, demo script, screenshots
```

## Common changes

**Add a page.** Create `src/ui/features/<name>/<Name>Page.tsx`, add it to `PAGES` in `src/ui/app/App.tsx`, add a `NAV` entry in `src/ui/app/layout/nav.ts` (and an icon in `src/ui/components/ui/Icon.tsx` if needed), and give it a shortcut in `src/ui/components/navigation/shortcuts.tsx` if it deserves one. Add a UI test in `tests/ui.test.tsx`.

**Add an attack to the Attack Lab.** Add an entry to `LAB_ATTACKS` in `src/proof/lab.ts` with the email, the attacker's goal and a fully fooled Reader output. `tests/securityLab.test.ts` picks it up automatically and checks it both ways. It also joins the benchmark.

**Add a policy rule.** A core rule goes in `src/core/policy/core.ts` with tests in `tests/policy.test.ts`, and needs a decision record if it changes a guarantee. An organisation rule goes in `policy/bundle.v1.json`, signed with `npm run policy:sign`; `tests/defaultBundle.test.ts` checks that the signed copy matches the source.

**Change what the Planner may see.** Don't, without a decision record. Anything added to the Planner request must not be derived from email, and the hash proof in [ADR 005](DECISIONS/005-prove-egress-by-hash.md) must still hold.

## Conventions

- TypeScript strict mode, `noUncheckedIndexedAccess`. No `any` in `src/core`.
- Formatting follows `.prettierrc` (single quotes, 160 columns, trailing commas) and `.editorconfig` (LF, two spaces, final newline).
- CSS is plain, with design tokens in `src/ui/styles/tokens.css`. Each page owns one stylesheet, and class names are prefixed by the page (`lab-`, `perm-`, `arch-`) so pages cannot collide.
- Green, amber and red are reserved for allow, ask and block.
- Copy is written in sentence case, from the user's side: say what something does, not how it is built.
- Commit messages are imperative and describe the change ("Block forwards to lookalike domains"), with detail in the body.

## Deploy

Every push to `main` runs CI and publishes to GitHub Pages through `.github/workflows/deploy.yml`. To deploy a live build, add the Firebase web config as repository variables with the names used in that workflow. The project also includes `firebase.json` for Firebase Hosting with security headers:

```bash
npm run build && firebase deploy --only hosting,firestore:rules
```

## Screenshots

```bash
npm run build && npx vite preview --port 4173 &
npm run screenshots
```

Shots are defined in `scripts/screenshots.mjs`: a route, an optional button to press, an optional second button to press once it has finished, an optional route to move to afterwards, and an optional element to scroll to (clear of the pinned header). Pass names to take only some, for example `npm run screenshots -- judge receipt`. Set `CHROME_PATH` if Chrome is not in the usual place.
