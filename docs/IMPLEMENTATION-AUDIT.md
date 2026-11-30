# Implementation audit

An audit of what GloveBox actually does, traced through the code rather than taken from the README. Written before the A–H work began, on 30 November 2026, against commit `26a4592`. Each later section of this file records what changed.

Status words used throughout:

| Word | Meaning |
| --- | --- |
| **Implemented** | The code path exists and is reachable from the interface |
| **Tested** | Covered by automated tests that run in CI |
| **Live verified** | Seen working against real Firebase and Gemini models, with evidence |
| **Simulated** | Runs with deterministic stand-ins for models (replay mode, rule-based Reader, built-in plans) |
| **Not verified** | Code exists but has never been run against the real service it calls |

## 1. How the mode is chosen

`src/config/env.ts` reads the Vite environment at build time. If `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_APP_ID` are all present, `runMode()` returns `live`; otherwise `replay`. The GitHub Pages workflow passes these from repository variables. Nothing at runtime can switch replay to live or the reverse.

In live mode the Reader is chosen per session (`Session.readerKind`):

| Gemini Nano | Cloud consent ticked and allowed by Remote Config | Reader used |
| --- | --- | --- |
| `available` | no | Gemini Nano, `ONLY_ON_DEVICE` |
| `available` | yes | Gemini Nano, `PREFER_ON_DEVICE` |
| not available | no | Rule-based Reader on the device (no model) |
| not available | yes | `PREFER_ON_DEVICE`, which runs in the cloud |

In replay mode the Reader is recorded outputs for the demo inbox, then the rule-based Reader.

## 2. Execution path of one request

```
AskPage.ask()                                   src/ui/features/ask/AskPage.tsx
  session.plannerPreview(request)               builds the request the firewall would send
  session.plan(request)                         src/app/session.ts
    buildPlannerRequest()                       src/core/egress/firewall.ts   (tainted strings rejected by type)
    measureCrossing()                           SHA-256 with the real inbox vs an empty inbox
    if hashes differ → not sent, built-in plan
    live:   planInCloud()                       src/ai/planner.ts             ONLY_IN_CLOUD, schema-locked
    replay: replayPlan()                        src/ai/replay.ts
  preflight(plan)                               src/core/plan/preflight.ts    best/worst case through the policy
  session.run(plan)                             runPlan()                     src/core/interpreter/interpreter.ts
    reader.classify / extract / summarize       live: src/ai/reader.ts   replay: replay.ts, ruleReader.ts
    verifyField()                               src/core/evidence.ts          quote must exist and support the value
    evaluate()                                  src/core/policy/              allow < ask < block, strictest wins
  judge()                                       src/core/proof/oracle.ts      independent check of allowed actions
  session.events.add() / approvals.addRun()     security log and approval queue
```

## 3. Inventory

| Area | Status | Evidence |
| --- | --- | --- |
| Sender trust (auth results, lookalikes, punycode, display names) | Implemented, tested | `tests/trust.test.ts`, `lookalike.test.ts`, `authResults.test.ts` |
| X-ray for hidden text | Implemented, tested | `tests/scanner.test.ts`, `inspect.test.ts` |
| Evidence check and two-run consensus | Implemented, tested | `tests/evidence.test.ts`, `reader.test.ts` |
| Tripwire canary | Implemented, tested | Proof Mode E6, `tests/proof.test.ts` |
| Egress firewall: tainted types and hash proof | Implemented, tested, enforced | `tests/egress.test.ts`, `firewallLog.test.ts` |
| Plan IR, wire format, preflight | Implemented, tested | `tests/plan.test.ts`, `wire.test.ts`, `preflight.test.ts` |
| Interpreter with provenance labels | Implemented, tested | `tests/interpreter.test.ts`, `labels.test.ts` |
| Policy core I1–I4 and signed tighten-only bundles | Implemented, tested | `tests/policy.test.ts`, `bundle.test.ts`, `defaultBundle.test.ts` |
| Independent oracle | Implemented, tested | used by fuzzer, benchmark, Attack Lab |
| Proof Mode, fuzzer, Attack Lab, adversarial benchmark | Implemented, tested, simulated | `tests/proof.test.ts`, `securityLab.test.ts`, `fuzz/` |
| Security log, permissions, approvals, architecture explorer | Implemented, tested | `tests/ui.test.tsx`, `securityLab.test.ts` |
| Inspect, Lookalike Radar, BEC Shield, Arena | Implemented, tested, simulated | `tests/ui.test.tsx`, `arena.test.ts` |
| Replay mode | Implemented, tested | the whole suite runs in it |
| Live Reader on Gemini Nano through Firebase AI Logic | Implemented, **not verified** | no test can reach a model; no recorded live run |
| Cloud Planner on Gemini through Firebase AI Logic | Implemented, **not verified** | same |
| Live naive baseline | Implemented, **not verified** | same |
| App Check with reCAPTCHA Enterprise | Implemented, **not verified** | initialised in `src/firebase/app.ts`; never exercised |
| Remote Config delivery and live updates | Implemented, tested offline, **not verified** live | bundle verification tested; fetch path not |
| Firestore writes and rules | Implemented, **not verified** | rules exist in `firestore.rules`; no emulator tests |
| Deployed site | Replay mode unless repository variables are set | the variables could not be read from here; the owner must confirm |

## 4. Gaps and defects

| # | Finding | Severity | Planned fix |
| --- | --- | --- | --- |
| 1 | `reader.ts` treats a missing `inferenceSource` as `on_device`. The location is inferred, not observed. | High | Record `unknown` and fail closed |
| 2 | When the Reader runs `ONLY_ON_DEVICE` and the response reports `in_cloud`, the call is written to the egress audit and the result is **still used**. | High | Reject the result, stop the run, log a violation |
| 3 | The Planner treats a missing `inferenceSource` as `in_cloud`. | Low | Record `unknown` |
| 4 | Default Planner model `gemini-3.7-flash` is routed to `gemini-3.8-flash` on the Gemini Developer API and shuts down on Agent Platform on 28 January 2027. | Medium | Default to `gemini-3.8-flash` in code and the Remote Config template |
| 5 | Egress evidence is a construction proof (types plus hash comparison). Nothing inspects the bytes the browser actually sends. | Medium | Payload inspector on the exact Planner body, and a network tripwire on fetch, XHR and beacons with a destination allowlist |
| 6 | There is no per-run record that ties together inference sources, models, hashes, bytes, policy version, decisions and timings. | Medium | One execution record feeding receipts, the explainer and the security log |
| 7 | The Status page shows what Chrome reports as available, not what has actually run. | Medium | Show the last verified on-device and cloud executions separately from availability |
| 8 | Decision cards show the decision and sources, but not what is missing, what to verify, or safe next steps. | Medium | Decision review cards driven by the policy result |
| 9 | No single entry point for evaluators. | Medium | Judge Mode with capability detection and a Live Firewall view |
| 10 | Benchmark cases are generated in TypeScript; there is no shared, language-neutral vector set, and no stress tests. | Medium | `shared/test-vectors.json`, a vector runner, stress tests |
| 11 | Rate limiting relies on Firebase AI Logic's per-user limits and Firestore rules; nothing documents the expected settings. | Low | Document the console settings in the judge guide |
| 12 | No linter in CI. | Low | Recorded as a limitation |

## 5. A deliberate difference from the requested architecture

The A–H brief describes the cloud Planner receiving "validated and sanitized Reader output". GloveBox is stricter: the Planner receives **no** email-derived bytes at all, sanitized or not. It plans over names (handles and field names), and the interpreter fills in verified values on the device. Sending sanitized fields would weaken guarantee G1 and the hash proof that backs it, so the Live Firewall view and the receipts show the Planner request as it really is, with zero bytes of email or Reader output in it. See [ADR 001](DECISIONS/001-split-planner-and-reader.md) and [ADR 005](DECISIONS/005-prove-egress-by-hash.md).

## 6. What cannot be verified from the build environment

The build and test environment has no Gemini Nano and no access to Firebase endpoints. Everything that needs a real model or a real Firebase project is marked **not verified** until it has been run in desktop Chrome against a configured project, and the evidence (a receipt with an observed `inferenceSource`) is recorded in [TEST-MATRIX.md](TEST-MATRIX.md).

## 7. What changed after the audit

| # | Finding | Status now | Where |
| --- | --- | --- | --- |
| 1 | Missing `inferenceSource` assumed `on_device` | Fixed: recorded as `unknown` and rejected for the Reader | `src/core/inference/verify.ts`, `src/ai/reader.ts` |
| 2 | `ONLY_ON_DEVICE` result from the cloud still used | Fixed: discarded before parsing, run stopped, violation logged | same, and `Session.run` |
| 3 | Planner location assumed `in_cloud` | Fixed: recorded as `unknown`, not verified | `src/ai/planner.ts` |
| 4 | Planner model being retired | Fixed: default `gemini-3.8-flash` | `src/config/env.ts`, `remoteconfig.template.json` |
| 5 | Egress was a construction proof only | Fixed: hash proof enforced, payload measured byte for byte, network tripwire watches the page while reading | `src/core/egress/inspect.ts`, `src/app/networkTripwire.ts` |
| 6 | No per-run record | Fixed: one execution record feeds the receipt, explainer and log | `src/app/execution.ts`, `src/core/receipt/receipt.ts` |
| 7 | Status showed availability as if verified | Fixed: verified capabilities shown separately | `src/app/capabilities.ts`, Status page |
| 8 | Decision cards did not say what to check | Fixed: decision review cards | `src/core/review/review.ts` |
| 9 | No entry point for evaluators | Fixed: Judge Mode with the Live Firewall view | `src/app/judge.ts`, `src/ui/features/judge/` |
| 10 | No shared vectors or stress tests | Fixed: 32 vectors, stress suite, dashboard | `shared/test-vectors.json`, `src/proof/vectors.ts` |
| 11 | Rate limits undocumented | Documented | [JUDGE-GUIDE.md](JUDGE-GUIDE.md) |
| 12 | No linter | Still open | [ROADMAP.md](../ROADMAP.md) |

Defects found while building this, and fixed:

- The built-in planner gave "Turn meeting requests into calendar events" the requests plan, because it matched "request" before "meeting".
- The X-ray merged every hidden run with the same reasons into one span, even with visible text between them, so later passages lost their place on the UV lamp.
- The rule-based Reader missed day-first dates, meeting times with a date, meeting titles and requested file names, so some legitimate tasks were refused as incomplete.

The live paths (Gemini Nano, the cloud Planner, App Check, Remote Config and Firestore) are still **not verified** from the build environment. [TEST-MATRIX.md](TEST-MATRIX.md) lists exactly what verifying each one takes.
