# Test matrix

What has been verified, and how. Each column is a different kind of evidence, and a cell is ticked only when that kind of evidence exists. A simulated test is never counted as a live one.

| Column | Meaning |
| --- | --- |
| **Impl.** | The code path exists and is reachable from the interface |
| **Unit** | Automated tests of the module on its own |
| **Integ.** | Automated tests through several real modules together (session, interpreter, policy) |
| **Browser** | Run in a real Chrome (headless, for screenshots and click-throughs), not only in jsdom |
| **Hardware** | Run against Gemini Nano on a real device |
| **Live** | Run against a real Firebase project with a real Gemini model |
| **Replay** | Run in replay mode with deterministic stand-ins for the models |

✓ = verified. ✗ = not verified. – = does not apply.

Last updated 30 November 2026, at 352 automated tests in 52 files, all passing.

## A. Live hybrid inference

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Firebase init and mode selection | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | `src/config/env.ts`; live on the deployed site with project `glovebox-fec52` |
| App Check verified by issuing a token | ✓ | – | ✗ | ✓ | – | ✓ | ✓ (reports not configured) | Live: a reCAPTCHA Enterprise token was exchanged on the deployed site, in Chrome 158 and in a second Chromium-based browser |
| Supported model ids (`gemini-3.8-flash`, `gemini-3.5-flash-lite`) | ✓ | – | – | – | – | ✓ | – | Both accepted by Firebase AI Logic on the live project |
| Reader `ONLY_ON_DEVICE`, fails closed when Nano cannot run | ✓ | ✓ | – | ✗ | ✗ | ✗ | – | `tests/readerBoundary.test.ts` with a fake model |
| Reader location from `inferenceSource` only; unknown rejected | ✓ | ✓ | – | ✗ | ✗ | ✗ | – | `tests/inferenceVerify.test.ts`, `tests/readerBoundary.test.ts` |
| Consented `PREFER_ON_DEVICE` cloud fallback, recorded with reason | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | – | same |
| Planner `ONLY_IN_CLOUD`, location recorded, malformed output rejected | ✓ | ✓ | ✓ | ✓ | – | partly | ✓ | `tests/plannerBoundary.test.ts`. Live: `gemini-3.5-flash-lite` answered from the cloud in 2.7 s and its malformed plan was refused. `gemini-3.8-flash` has not answered yet: HTTP 500 "high demand", 30 s timeouts, then a free-tier quota error |
| Planner time limit (30 s) and one retry on the fallback model | ✓ | ✓ | – | ✓ | – | ✓ | – | Live: the limit cut off `gemini-3.8-flash` and the retry on `gemini-3.5-flash-lite` answered |
| Status shows verified separately from configured | ✓ | ✓ | – | ✓ | ✗ | ✗ | ✓ | `tests/capabilities.test.ts`, screenshots |

## B. Judge Mode

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Capability detection | ✓ | ✓ | – | ✓ | ✗ | ✗ | ✓ | `tests/capabilities.test.ts` |
| Sample attacks through the session pipeline | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/judge.test.ts`, `tests/ui.test.tsx` |
| Pasted email | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | same |
| Replay results labelled; never mixed with live | ✓ | – | ✓ | ✓ | – | ✗ | ✓ | `tests/ui.test.tsx` checks the labels |

## C. Live Firewall view

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Three columns filled from the real run | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/ui.test.tsx`; the Reader's raw output and the exact request are shown |
| Stages revealed as they finish | ✓ | – | ✓ | ✓ | – | ✗ | ✓ | `tests/judge.test.ts` checks the stage order |

## D. Egress proof and receipts

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Byte-level payload inspection | ✓ | ✓ | ✓ | ✓ | – | ✗ | ✓ | `tests/egressInspect.test.ts` |
| Hash proof enforced: a moving request is not sent | ✓ | ✓ | ✓ | – | – | ✗ | ✓ | `tests/egress.test.ts` |
| Receipt from one execution record | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/execution.test.ts` |
| Seal and verify (app and `scripts/verify-receipt.mjs`) | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/receipt.test.ts` runs the script |

## E. Network tripwire and fail-closed

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fetch, XHR, beacon and resource watching | ✓ | ✓ | ✓ | ✓ (installed) | – | ✗ | ✓ | `tests/networkTripwire.test.ts` |
| Run stops and drops proposals on a violation | ✓ | – | ✓ | ✗ | – | ✗ | ✓ | `tests/execution.test.ts` |
| Private reading refused without the tripwire | ✓ | – | ✗ | ✗ | – | ✗ | – | `Session.run`; not reachable in tests |
| Tamper cases: destination, source, Reader output, policy version, missing model, fallback, Planner output | ✓ | ✓ | ✓ | – | ✗ | ✗ | ✓ | the suites above, plus `tests/vectors.test.ts` |

## F. Hybrid decision explainer

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ten answers and a timestamped timeline from the record | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/ui.test.tsx` |
| In the security log and receipt | ✓ | – | ✓ | ✓ | – | ✗ | ✓ | same |

## G. Decision review cards

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Three states from the policy result; blocks not approvable | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/review.test.ts`, `tests/ui.test.tsx` |
| Provenance per value; AI output never shown as verified | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/review.test.ts` |

## H. Red-team benchmark

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 shared vectors, 15 attack categories, 8 legitimate | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/vectors.test.ts`; Benchmark page |
| Independent oracle | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/vectors.test.ts` checks it imports no policy code |
| Stress tests | ✓ | – | ✓ | – | – | – | ✓ | `tests/stress.test.ts` |
| Dashboard with pass/fail and links to cases | ✓ | – | ✓ | ✓ | – | – | ✓ | `tests/ui.test.tsx` |

## Added the same evening

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Zero-Trust Action Gateway and its eight tampering attacks | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/gateway.test.ts`, `tests/ui.test.tsx` |
| BEC investigation and Vendor Trust Ledger | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | `tests/bec.test.ts`, `tests/ui.test.tsx` |
| Protection overview, security pipeline, tripwire panel | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/ui.test.tsx`; statuses read real session state |
| Proving ground: three configurations | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/provingGround.test.ts`, `tests/ui.test.tsx`; live configuration B needs the live site |
| Payload-bound approval envelope in receipts | ✓ | ✓ | ✓ | – | – | – | ✓ | `tests/approvalEnvelope.test.ts` |
| Vendor Trust Record and taken-over vendor scenario | ✓ | – | ✓ | ✓ | – | – | ✓ | `tests/vendorTrust.test.ts`, `tests/ui.test.tsx` |
| Gmail connection | ✗ | – | – | – | – | – | – | Designed in [GMAIL-INTEGRATION.md](GMAIL-INTEGRATION.md), not built |
| Complete security demonstration and welcome | ✓ | – | ✓ | ✓ | ✗ | ✗ | ✓ | `tests/demo.test.ts`, `tests/ui.test.tsx` |

## Earlier features

| Item | Impl. | Unit | Integ. | Browser | Hardware | Live | Replay |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sender trust, X-ray, evidence, consensus, canary | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ |
| Plan IR, preflight, interpreter, policy, signed bundles | ✓ | ✓ | ✓ | ✓ | – | ✗ (Remote Config delivery) | ✓ |
| Proof Mode, fuzzer, Attack Lab, adversarial benchmark | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | ✓ |
| Inbox, Ask, Inspect, Radar, BEC Shield, Arena, Status, log, permissions, architecture | ✓ | – | ✓ | ✓ | ✗ | ✗ (Arena tally) | ✓ |

## Not yet verified, and what it takes

| Gap | What is needed |
| --- | --- |
| Gemini Nano on real hardware | Chrome 158 on the owner's Mac reports the model ready. Still needed: one completed run whose receipt shows the Reader `"observed": ["on_device"]` |
| A valid plan from `gemini-3.8-flash` | On 30 November the free tier answered "high demand" and then a quota error. A run when quota is available (or on the Blaze plan) whose receipt shows `planner.observed: "in_cloud"` with a valid plan |
| Consented cloud Reader | The consent box ticked on Status and one run whose receipt shows the Reader `in_cloud` with consent |
| Firestore rules | Firestore is not set up for the project, and the rules have no emulator tests yet |

Live checks so far were made on the deployed site on 30 November 2026, in Chrome 158 on the owner's Mac and in a second Chromium-based browser (version 156, without Gemini Nano). Remote Config was fetched and its signed policy verified in both. Live verification is finished by the repository owner with their Firebase project, and the resulting receipts are the evidence.
