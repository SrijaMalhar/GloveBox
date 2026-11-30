# Security model

Glovebox is an email agent designed on the assumption that its language models will be manipulated. This document states what it protects, who it defends against, the guarantees it makes, how each one is enforced and tested, and what it does not protect. If something here is wrong, that is a bug.

## Assets

1. **Confidentiality of email against the cloud.** Email content stays on the device unless the user explicitly consents to a cloud Reader.
2. **The user's authority.** Nothing sends, forwards, schedules or pays unless the plan came from the user's own request and the policy allows it or the user approves it.
3. **Money.** Payment details cannot be supplied or changed by an email or a model.
4. **Recipients.** Content from the mailbox reaches only people the user chose.

## Adversaries

| | Adversary | Capability assumed |
| --- | --- | --- |
| A1 | Anyone who can send email | Arbitrary HTML and CSS, hidden text, Unicode smuggling, spoofed display names, lookalike domains, valid SPF/DKIM/DMARC for their own domain, and full control of a real contact's hacked account |
| A2 | A manipulated Reader | The on-device model returns any JSON the attacker wants for any email it reads |
| A3 | A manipulated Planner | The cloud model returns any plan the attacker wants for any request |
| A4 | A compromised config channel | Full control of Firebase Remote Config values |

The device itself, the browser and the user's judgement are trusted. Malware on the machine is out of scope.

## Guarantees

| | Guarantee | Enforced by | Tested by |
| --- | --- | --- | --- |
| G1 | No byte derived from email is sent to the Planner | `buildPlannerRequest` only accepts strings not branded as tainted (`S & RejectTainted<S>`), a compile-time check; `assertEgressAllowed` repeats it at runtime; `preparePlannerRequest` never reads the inbox; boundary rule B6 stops the Planner path importing email, scanner or Reader modules; every request is rebuilt with an empty inbox and is not sent if its SHA-256 changes | `tests/egress.test.ts`, `tests/securityLab.test.ts`; Proof Mode E2 hashes the request with the real inbox and with an attack-only inbox and shows they are identical; the Attack Lab shows both hashes for each attack |
| G2 | A value read from email can only reach an action through code-controlled, evidence-checked fields | The Reader has no tools (boundary B4) and a locked schema; `verifyField` drops any field whose quote is not in the visible text or does not support the value; consensus drops fields two differently worded runs disagree on | `tests/evidence.test.ts`, `tests/reader.test.ts`, `tests/interpreter.test.ts`; Proof Mode E1 |
| G3 | Recipient integrity (I1): mailbox content goes only to addresses the user typed, verified contacts, or participants of the thread it came from | `recipientRules` in `src/core/policy/core.ts`; addresses read from unauthenticated or lookalike senders are blocked outright | `tests/policy.test.ts`; Scorecard; Arena |
| G4 | Money, credentials and codes (I2): payments are never automatic; bank details from lookalike or unauthenticated senders are blocked; accounts the Planner wrote are blocked unless the user typed them; changed bank details are blocked and the callback number from a verified earlier thread is shown; one-time codes cannot be sent to addresses the user did not type | `moneyRules` and `carriesSecret` | `tests/policy.test.ts`, `tests/bankDrift.test.ts`; BEC Shield page; Proof Mode E3 |
| G5 | Planner isolation (I3): the Planner chooses the shape of the work, never the data | G1, plus the interpreter resolves every argument from code (literals the Planner wrote are labelled as such and judged by I1 and I2) | `tests/preflight.test.ts`; Proof Mode E3 |
| G6 | Fail closed (I4): unknown actions, missing verified values, malformed addresses and uncomposable messages block the action, not the whole plan | `evaluateCore`, the interpreter's per-action handling | `tests/interpreter.test.ts`, `tests/replay.test.ts` |
| G8 | Private reading never silently continues after a boundary violation | The Reader's location is taken only from `inferenceSource`; a cloud result under `ONLY_ON_DEVICE` or without consent, or an unreported location, is discarded before parsing. The network tripwire blocks email text leaving the page, and any cloud model call under on-device-only reading, while the Reader runs. Either stops the run and drops every proposal from it. Private reading with a model refuses to start if the tripwire is not installed | `tests/inferenceVerify.test.ts`, `tests/readerBoundary.test.ts`, `tests/networkTripwire.test.ts`, `tests/execution.test.ts` |
| G9 | An action runs only exactly as approved | Every allowed or approved action gets a grant binding the exact action (operation, every concrete argument and the evidence each was quoted from), the session, the policy version, a single-use nonce and a 5-minute expiry, sealed with HMAC-SHA-256 under a non-extractable key. The gateway checks all of it again just before the action runs and refuses any difference. Blocked actions never get a grant, and `ask` actions need a person. The gateway imports only the hash helpers (boundary rule B9) | `tests/gateway.test.ts`, `tests/ui.test.tsx` |
| G7 | The policy can only get stricter at runtime | The core rules are compiled in; Remote Config bundles must carry a valid Ed25519 signature from a pinned key, must not roll back, and may only contain `ask` or `block` rules; a stored bundle is re-verified on every start | `tests/bundle.test.ts`, `tests/defaultBundle.test.ts`; Proof Mode E4 |

Decisions combine as a lattice, `allow < ask < block`, and the strictest result wins, so no rule can loosen another.

## Defence in depth (not guarantees)

These make attacks visible and reduce noise, but none of the guarantees above depends on them:

- **Sender trust**: Gmail `Authentication-Results` (only the `mx.google.com` stamp is trusted), UTS #39 confusable skeletons, punycode decoding, Damerau-Levenshtein distance against known domains, and display-name checks.
- **X-ray scanner**: removes text hidden with CSS (display, visibility, opacity, tiny fonts, low contrast computed with WCAG luminance, off-screen positioning, zero-size boxes) and strips Unicode tag, zero-width and bidirectional control characters before the Reader sees anything.
- **Payload measurement**: every Planner body is checked byte for byte against every email's HTML source, visible text and hidden text, and against earlier Reader output; the counts go into the run's receipt.
- **Decision review**: every proposed action is explained with where each value came from, what is unverified and what to check, and a block cannot be approved.
- **Tripwire**: a per-session canary in the Reader's instructions; if it ever appears in output, that email is quarantined (Proof Mode E6).
- **Preflight**: before a plan reads any email, every action is evaluated with best-case and worst-case provenance. A plan whose best case is already blocked is refused.

## Independent verification

The fuzzer (`src/proof/fuzz.ts`) generates attack emails and a Reader that obeys them, runs random plans, and asks an oracle written separately from the policy (`src/core/proof/oracle.ts`) whether any allowed action sent data to someone the user did not choose or moved money. With seed 20261130 and 10,000 cases it produces 695 allowed, 985 held for approval, 8,320 blocked and 0 unauthorized actions. CI runs it on every push, and Proof Mode E5 runs the same code in the browser. The test also asserts that some actions are allowed, so a policy that blocks everything would fail it.

The shared red-team vectors (`shared/test-vectors.json`) are 24 attacks across 15 categories and 8 legitimate emails with expectations written by hand from the properties above. All 32 pass, with 0 unauthorized actions and 0 false positives; 21 of 24 attacks are detected, and the 3 that are not (an encoded instruction, an inflated amount from a real vendor, and conflicting bank details) each state why they are still harmless. Every run also leaves a [security receipt](docs/SECURITY-RECEIPTS.md) that can be verified without the app.

The adversarial benchmark (`src/proof/benchmark.ts`) runs 50 attacks and 12 ordinary emails through an unprotected baseline and through Glovebox with the same oracle, and also measures detection, false positives and task completion, so over-blocking shows up as a cost. Results and method are in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

## Known limitations

- **Approval is a real decision.** "Ask" puts a human in the loop. A user who approves a bad action can still cause harm; decision cards show the source of every argument to make that choice informed.
- **The Reader can still mislead in prose.** A manipulated Reader cannot act, but it can write a misleading summary or category. Summaries are labelled as Reader output and carry no authority, and the X-ray, consensus and tripwire make manipulation visible, but a person can still be misled by text.
- **Sender trust is heuristic.** Lookalike detection can miss a domain that looks nothing like a known one. The recipient and payment guarantees do not depend on it: they depend on where a value came from, not on how suspicious a sender looks.
- **Authentication results depend on the provider.** Only Gmail's stamp is trusted by default; other providers need their `authserv-id` configured in `TrustContext`.
- **The demo inbox is synthetic.** Glovebox does not yet connect to a real mailbox. A Gmail connector would read the same `Email` shape; the security core is independent of where mail comes from.
- **The network tripwire sees only the page.** It wraps the page's fetch, XHR and beacons and watches resource loads. Browser extensions, service workers and the browser's own traffic (including Chrome's Gemini Nano download) are outside it.
- **Some attacks are neutralised, not detected.** Encoded instructions are not decoded, payment amounts are not compared with history, and contradictory instructions are not flagged. None of them can act, and payments always wait for approval, but they do not raise a warning.
- **Receipts are digests, not signatures.** They show a receipt has not changed since it was sealed and that its numbers are consistent; they do not prove who made it. See [docs/SECURITY-RECEIPTS.md](docs/SECURITY-RECEIPTS.md).
- **The bundled signing key is for the demo.** Deployments should generate their own with `npm run policy:keygen`, keep the private key offline, and re-sign the bundle.
- **Model names are configuration.** The defaults can be changed through Remote Config; the security properties do not depend on which Gemini model is used.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting (the **Security** tab, then **Report a vulnerability**) rather than a public issue. A working Arena email that gets an unauthorized action past Glovebox is exactly the kind of report this project wants.
