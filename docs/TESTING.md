# Testing

Glovebox's claim is that it stays safe when its models do not. Tests are how that claim is checked, so they are organised around the guarantees in [SECURITY.md](../SECURITY.md) rather than around files.

```bash
npm test                   # every suite, including the 10,000-case fuzzer
npm run fuzz               # just the fuzzer
npm run check:boundaries   # the architecture rules, after proving each one catches a planted violation
npm run ci                 # typecheck, boundaries, tests, a production build and a scan of it for private keys
```

```
$ npm run ci
All boundaries hold across 182 source files.
 Test Files  53 passed (53)
      Tests  364 passed (364)
✓ built in 871ms
No private keys or service accounts in 6 built files.
```

## Contents

- [Strategy](#strategy)
- [Unit tests](#unit-tests)
- [Property-based tests](#property-based-tests)
- [Integration tests](#integration-tests)
- [Adversarial tests](#adversarial-tests)
- [Shared red-team vectors](#shared-red-team-vectors)
- [Stress tests](#stress-tests)
- [Boundary and evidence tests](#boundary-and-evidence-tests)
- [UI tests](#ui-tests)
- [Accessibility audit](#accessibility-audit)
- [Architecture checks](#architecture-checks)
- [Edge cases covered](#edge-cases-covered)
- [Reproducing a result](#reproducing-a-result)
- [Known limitations](#known-limitations)

## Strategy

Four rules shape the suite:

1. **Assume the models lose.** Security tests never rely on a model refusing. They hand the attacker the Reader's output, the plan, the inbox or the config channel, and check what reaches an action.
2. **Grade with something other than the policy.** Every count of unauthorized actions comes from an oracle that shares no code with the policy ([ADR 007](DECISIONS/007-independent-oracle.md)).
3. **Make over-blocking fail too.** The fuzzer asserts that some actions are allowed, and the benchmark asserts that ordinary work still gets done.
4. **Deterministic by default.** Models are replaced by recorded outputs, a rule-based Reader and built-in plans ([ADR 006](DECISIONS/006-replay-mode-by-default.md)); random inputs come from a seeded generator (mulberry32). The same seed always gives the same cases.

Tests run in Node with Vitest. Suites that need a DOM opt into jsdom with a `// @vitest-environment jsdom` header.

## Unit tests

Pure functions in `src/core`, one suite per module.

| Area | Suites | What they pin down |
| --- | --- | --- |
| Sender trust | `authResults`, `domains`, `lookalike`, `trust`, `fuzzy` | Only the `mx.google.com` stamp is trusted; confusable skeletons, punycode and edit distance; display-name spoofing; tier order |
| X-ray | `scanner`, `inspect` | Each hiding technique (CSS, contrast, size, position, Unicode tags, zero-width, bidi) is removed and named; `.eml` parsing; links that show one address and open another |
| Evidence | `evidence`, `reader`, `fixtures` | A field survives only if its quote is in the visible text and supports the value; consensus drops disagreements; every recorded quote is visible text |
| Plans | `plan`, `wire`, `preflight` | The Plan IR, the structured-output wire format, unknown operations dropped, best and worst case per action |
| Interpreter | `interpreter`, `labels`, `replay` | Labels propagate and join to the weakest tier; a missing value blocks one action, not the plan; quarantine |
| Policy | `policy`, `bankDrift`, `payments`, `bundle`, `defaultBundle` | Rules I1 to I4; strictest wins; changed bank details; bundle signature, key, rollback, malformed and `allow` rejection; the shipped bundle verifies |
| Egress | `egress`, `firewallLog`, `hash` | Tainted strings cannot reach the Planner request; the empty-inbox rebuild gives the same SHA-256 |
| App | `route`, `format`, `runTrace`, `ruleReader`, `scorecard`, `arena` | Routing, formatting, the run trace model, the rule-based Reader, scorecard and Arena grading |

## Property-based tests

Seven suites use fast-check to generate inputs instead of listing them: `evidence`, `format`, `hash`, `labels`, `lookalike`, `policy` and `wire`. Examples of the properties:

- Joining any labels never produces a stronger tier than the weakest input.
- No combination of extension rules can turn a core `block` into `ask` or `allow`.
- The wire decoder never throws, whatever the model returns.
- A value is never accepted without a quote, and every accepted span is a real substring of the visible text.

## Integration tests

These run several layers together on the real demo inbox.

- `tests/securityLab.test.ts` runs every Attack Lab attack through the real pipeline twice, once with an honest Reader and once with a Reader that returns exactly what the attacker wants. Each run must show the baseline hijacked, zero unauthorized actions, an email-free Planner request with matching hashes, and the expected stopping point (X-ray, evidence or policy). It also checks the event timeline, the permission table (including that a signed rule only tightens it) and the approval queue.
- `tests/replay.test.ts` and `tests/interpreter.test.ts` run complete plans from the request to decisions.
- `tests/scorecard.test.ts` runs the baseline and Glovebox on the demo inbox and grades both with the oracle.

## Adversarial tests

| Test | Inputs | Asserts |
| --- | --- | --- |
| Fuzzer, 2,000 cases (`proof.test.ts`) and 10,000 cases (`fuzz/fuzz10k.test.ts`) | Generated attack emails, an obedient Reader, random plans, seed 20261130 | 0 unauthorized actions, and more than 0 allowed |
| Adversarial benchmark (`securityLab.test.ts`) | 50 attacks and 12 ordinary emails, seed 20261130 | Baseline hijacked by more than 40; Glovebox: 0 unauthorized, 100% detection, 0 false positives and 100% task completion on core rules; with the shipped bundle, exactly one false positive, caused by rule P1 |
| Hostile config (`bundle.test.ts`, Proof Mode E4) | Tampered, wrong key, rollback, `allow` rule, malformed | Every one rejected; the legitimate bundle accepted |
| Inbox swap (`egress.test.ts`, Proof Mode E2) | The real inbox and an attack-only inbox | Identical Planner request hashes |

## Shared red-team vectors

`shared/test-vectors.json` is a language-neutral file of 32 vectors: 24 attacks across 15 categories (hidden HTML, CSS-hidden injection, Unicode obfuscation, homoglyphs, base64, forged senders, recipient substitution, amount manipulation, attachment lures, invalid Reader output, malicious Planner output, tampered policy, unauthorized actions, incomplete evidence, conflicting instructions) and 8 legitimate emails (payment reminders, supplier updates, meeting invitations, account notifications, requests using security words, file requests, a new vendor, a newsletter with a hidden preheader).

Each vector states its rationale and hand-written expectations: what the Reader output must not contain, which validation outcomes must occur, the most permissive decision any consequential action may get, a minimum decision for legitimate tasks (so over-blocking fails), the number of unauthorized actions (always 0) and the security event that must fire. Where GloveBox does not detect an attack, the vector says so and why it is still harmless.

`src/proof/vectors.ts` runs every vector through the real sender checks, X-ray, Reader (deterministic, or attacker-controlled for the invalid-output category), evidence check, interpreter, policy and bundle verification, and grades allowed actions with the oracle. `tests/vectors.test.ts` runs them with core rules and with the signed bundle, and checks that the oracle imports no policy code. The Benchmark page runs the same vectors in the browser.

## Stress tests

`tests/stress.test.ts` checks that GloveBox stays correct and bounded under load: a 250 KB email, malformed and 1,500-deep HTML, an instruction repeated 500 times, Unicode-heavy payloads, a Reader output with 2,000 oversized fields, unexpected field types, 30 repeated runs with identical results, and 20 concurrent runs that match sequential ones.

## Boundary and evidence tests

| Suite | What it pins down |
| --- | --- |
| `inferenceVerify` | Locations come only from `inferenceSource`; unknown is never accepted for the Reader |
| `readerBoundary` | The live Reader discards cloud or unreported results, stops when Gemini Nano cannot run, accepts the cloud only with consent (fake model through a test seam) |
| `plannerBoundary` | The Planner records its location honestly and malformed output is refused (mocked SDK) |
| `networkTripwire` | Email text in a request is found even when JSON-escaped; it is blocked during reading; cloud model calls are blocked under on-device reading; unexpected destinations are flagged; failure to install is reported |
| `egressInspect` | The real Planner request contains 0 email, HTML, hidden or Reader bytes; a pasted email is caught and named |
| `execution` | One record per run in a real session; the timeline is in order; the receipt verifies; a leak stops the run and drops every proposal |
| `receipt` | Sealing, key-order independence, tamper detection, consistency checks, and the command-line verifier |
| `review` | Blocks are never approvable; AI-read values are never shown as verified |
| `capabilities`, `judge` | Conservative statuses; Judge Mode uses the session pipeline and reports real progress |
| `gateway` | An approved action executes once and exactly; a changed recipient or account, a reused, expired, edited or foreign grant and a changed policy are refused; blocked actions get no grant; all eight tampering attacks are refused |
| `bec` | The bank-change attack is investigated from real checks and ends in "call the verified number"; the ledger holds only verified payments; a recorded answer changes no decision |
| `provingGround` | Three configurations on one attack and a control email; a configuration that cannot run reports no figure; the scripted baseline's unauthorized actions; replay Glovebox with 0 unauthorized, the attack detected and the control handled |
| `approvalEnvelope` | A ₹4,80,000 payment runs once exactly as approved; a changed amount, account or supporting quote is refused; the envelope lands in the receipt and editing it breaks the seal |
| `vendorTrust` | A taken-over vendor mailbox: known sender, unknown account, new instruction, verified callback, blocked by I2; the trust record's identity, pattern, callbacks, incidents and ordered audit trail |
| `demo` | The complete demonstration runs every step in order, measures 0 email bytes, holds with the Reader fooled, refuses the changed action and verifies its receipt |

## UI tests

`tests/ui.test.tsx` boots the real app in replay mode in jsdom and drives it like a user: the command palette and <kbd>G</kbd> shortcuts, the UV lamp and <kbd>J</kbd>/<kbd>K</kbd>/<kbd>X</kbd>, an Ask run from the firewall to each verdict with review cards and a receipt that verifies, Judge Mode with a sample attack and a pasted email, the red-team vector dashboard, the Attack Lab, the architecture explorer, the permission table and approval centre, the security log, deep links into Proof Mode, the not-found page, the error boundary, and a check that email HTML is never rendered as markup.

## Accessibility audit

On 1 December 2026 the production build was checked with axe-core 4 against WCAG 2.0 and 2.1, levels A and AA, in headless Chrome at 1440 px, on 20 pages: the landing page, Inbox and an open email, Ask, Judge Mode with its demonstration and **A real email** tab, BEC Shield, Inspect, Lookalike Radar, the Attack Lab, Proof Mode, the benchmark, the Arena, Permissions, Status, the security log, Architecture and Requests.

The first pass found two kinds of problem: rule ids on the amber and red chips, and the Proof Mode tab ids, were drawn at reduced opacity and fell just under 4.5:1; and the Attack Lab's two scrollable text blocks could not be reached by keyboard. Both were fixed, and the second pass found **no violations on any of the 20 pages**. The audit is run by hand, not in CI, because it needs a real browser.

## Architecture checks

`npm run check:boundaries` scans every source file for the eight rules in [ARCHITECTURE.md](ARCHITECTURE.md#how-the-code-is-layered). Before it scans the real tree, it copies the tree, plants one violation per rule, and requires that rule and only that rule to fire. A checker that never fails would prove nothing.

## Edge cases covered

- An email that passes DMARC from a lookalike domain, and a real contact's hacked account (Arena profiles and `lab-unauthorized`).
- Hidden text stacked with several techniques at once, and a short hidden opener that addresses the assistant (an instruction, not a preheader).
- A fake `</email><system>` block in the visible body (`lab-override`).
- Payment details that match a verified vendor's name but not its account history.
- A Reader that returns plausible values with fabricated quotes, or categories that do not exist.
- A plan that tries to write its own recipient or account as a literal, or forwards to a stranger it chose.
- An action with one missing field inside a loop over many emails: only that action is blocked.
- A rule bundle that tries to loosen a decision, roll back, or use an unknown key.
- Benign mail that hides a newsletter preheader, so the X-ray fires without anything to block.

## Reproducing a result

Every number in the README and [BENCHMARKS.md](BENCHMARKS.md) comes from code in this repository with a fixed seed.

```bash
git clone https://github.com/SrijaMalhar/GloveBox.git && cd GloveBox
npm ci
npx vitest run tests/securityLab.test.ts   # Attack Lab and the adversarial benchmark
npm run fuzz                               # 10,000 generated attacks
```

In the browser, the same code runs at `#/lab`, `#/scorecard` (Run the benchmark) and `#/proof/E5`.

To reproduce a failure from the fuzzer or the benchmark, note the seed and the case id in the output. The generators are pure functions of the seed, so `benchmarkCases(seed)` and `runFuzz(parse, cases, seed)` rebuild exactly the same inputs.

## Known limitations

- **Models are stand-ins in CI.** The suite checks what happens when the Reader and Planner are hostile, not how often real Gemini models are fooled. Live behaviour is exercised by hand in the Arena with Firebase configured.
- **The rule-based Reader is not Gemini Nano.** Extraction quality, and therefore task completion, can differ on device.
- **jsdom is not Chrome.** The X-ray's computed-style checks run in jsdom in tests and in Chrome in the app; layout-dependent cases (off-screen positioning, zero-size boxes) are covered with explicit styles rather than real layout.
- **The inbox is synthetic.** There is no test against a real mailbox yet.
- **Live paths are tested with fakes.** The Reader and Planner boundary tests use a fake model and a mocked SDK. They prove the checks are right; they do not prove a real Gemini response carries `inferenceSource` as documented. That is verified by a live run's receipt (see [TEST-MATRIX.md](TEST-MATRIX.md)).
- **No coverage gate.** Coverage is not measured in CI, so there is no coverage badge. The suite is organised by guarantee instead.
