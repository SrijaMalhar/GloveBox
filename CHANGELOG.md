# Changelog

All notable changes to Glovebox are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Until 1.0.0, a minor version may change behaviour.

## [Unreleased]

### Added

- **Glovebox Shield for Gmail**, a Chrome extension (developer preview, `extension/`). On mail.google.com it runs the Inspect checks on the open message and puts a badge above it: lookalike senders, hidden instructions aimed at an AI, risky links. It makes no request and calls no model. Built with `npm run build:extension`; load `extension/dist` unpacked. The Gemini Nano Reader, Planner and gateway are not in it yet.
- **A real email in Judge Mode.** Open a `.eml` file or paste Gmail's *Show original*, and the whole agent runs on it: sender trust with the receiving server's real `Authentication-Results` stamp, the X-ray, the on-device Reader, the Planner, the policy and a receipt. It reuses the MIME reader from Inspect, refuses empty messages and anything over 2 MB, and shows what it read before the run.
- A **"For judges" table** in the README mapping each of the four judging criteria to where it can be checked.
- Judge Mode shows how long the current stage has been running.
- **Installable on Android and iPhone.** A web app manifest with standard and maskable icons, and the iOS home-screen tags, so Glovebox can be added to a phone's home screen and opens full screen. Chrome reports no installability errors. There is no service worker: nothing intercepts the app's own requests.
- The inbox welcome has a fourth way in, **Bring a real email**, which says plainly that the inbox is sample data and opens Judge Mode's **A real email**.
- The README answers four fair questions up front: whether the inbox is real, how to tell live Gemini Nano from replay, where each security claim is shown, and how a first-time judge finds their way.
- While Gemini Nano reads, the Live Firewall names the call in progress ("reading the request details a second, independent way") and how long it has taken, so a slow on-device call reads as progress.
- Inspect's **Run the whole agent on it** opens the message in Judge Mode's **A real email**, already read. The message is handed over in session storage and taken once.

### Fixed

- An axe-core audit (WCAG 2.1 A and AA) of 20 pages found rule ids on the amber and red chips and the Proof Mode tab ids just under 4.5:1 contrast, and two scrollable blocks in the Attack Lab that the keyboard could not reach. All are fixed; a second pass finds no violations.
- Pressing **Compare** in the proving ground, or the complete demonstration, while a Judge run was still reading on Gemini Nano made the tripwire refuse the comparison's cloud call. Runs that call models now take turns (`Session.exclusive`), and a refusal by the tripwire is explained in plain words.
- A Gemini Nano call that never answered left a run waiting forever. Each Reader call now gets 90 seconds (`READER_TIMEOUT_MS`); past that the run stops with the reason recorded, and nothing falls back to the cloud.

### Changed

- The Planner's instructions now state the rule for variable names, after a live `gemini-3.8-flash` plan with an empty name was rejected by validation.

## [0.3.0] - 2026-11-30

### Added

- **Zero-Trust Action Gateway**: every allowed or approved action gets a grant bound to the exact action, the session, the policy version, a single-use nonce and a 5-minute expiry, sealed with HMAC-SHA-256 under a non-extractable key, and is checked again just before it runs. A changed recipient or account, a reused, expired, edited or foreign grant, or a policy that changed after approval is refused. The Permissions page shows each check and runs eight tampering attacks against a fresh gateway.
- **BEC investigation and Vendor Trust Ledger**: every payment request gets findings from checks already made (sender identity, vendor history, whether the account was ever paid, change and urgency wording, supporting evidence, the decision) and a plain instruction. The ledger is built only from verified payments and answers you record after contacting the vendor; an email never adds trust, and a recorded answer changes no decision.
- **The complete security demonstration** at the top of Judge Mode (`#/judge/demo`): one button runs a real attack through the pipeline, with the Reader assumed fooled, an approved action changed before it runs, and the documented scripted baseline, then reports what was attempted, what was prevented and what proves it.
- **Protection overview and security pipeline** on the inbox, from real state: whether you are protected, the Reader, Planner and tripwire, emails needing attention, approvals waiting, recent events, and the path from the X-ray to the gateway with where each stage runs. A **tripwire panel** on the security log labels every detection as your inbox, a demonstration or replay.
- A first-visit **welcome** with three ways in and the 90-second walkthrough.
- **Proving ground** in Judge Mode: the selected attack and a legitimate control email against an unprotected baseline, live Glovebox and replay Glovebox, comparing unauthorized actions, detection, false positives, task completion, latency, where inference ran and bytes sent to the cloud. Live runs add the Reader's exact input and unmodified output and the canary result. A configuration that cannot run says so.
- **Payload-bound approvals**: the gateway's envelope also binds each argument's evidence reference, and the envelope (payload hash, recipient, account, amount, evidence, policy, nonce, expiry and the gateway's finding) is written into the run's receipt. See [APPROVAL-INTEGRITY.md](docs/APPROVAL-INTEGRITY.md).
- **Vendor Trust Record** (identity, payment domain, accounts, invoice pattern, callback sources, incidents, verification history, audit trail, JSON export) and a **taken-over vendor mailbox** scenario: a known, authenticated sender asking for an unknown account stays blocked until a call to the verified number.
- A design for a read-only Gmail connection in [GMAIL-INTEGRATION.md](docs/GMAIL-INTEGRATION.md), not shipped until it can be tested end to end.
- **Judge Mode** (`#/judge`, <kbd>G</kbd> <kbd>J</kbd>): what this browser can actually run, then any sample attack or a pasted email through the real pipeline in a **Live Firewall** view of three columns (untrusted Reader, schema gate, trusted Planner and policy) with the measured email bytes that crossed between them. Replay results are labelled as such.
- **Verified inference location.** Every Reader call is checked against the `inferenceSource` the SDK reports. A cloud result under `ONLY_ON_DEVICE` or without consent, or an unreported location, is discarded before parsing and stops the run. Each call is recorded with its mode, the availability Chrome reported, consent, the reason for the mode, where it ran and how long it took.
- **Network tripwire** that watches fetch, XHR, beacons and resource loads while the Reader runs, blocks requests carrying email text, blocks cloud model calls during on-device-only reading, and flags unexpected destinations. Private reading with a model refuses to start without it.
- **Payload inspection** of every Planner request, byte for byte, against every email's source, visible and hidden text and earlier Reader output.
- **Security receipts**: one execution record per run, sealed with SHA-256 over canonical JSON, verifiable in the app and with `node scripts/verify-receipt.mjs`. See [SECURITY-RECEIPTS.md](docs/SECURITY-RECEIPTS.md).
- **Hybrid decision explainer**: ten questions about the run (what ran on the device, what went to the cloud, why, what crossed, what was blocked) answered from the record, with a timeline.
- **Decision review cards**: approved for review, needs more verification, or unsafe, with where each value came from, what is unverified, what to check, and no approve button for blocks.
- **Shared red-team vectors** in `shared/test-vectors.json`: 24 attacks in 15 categories and 8 legitimate emails with hand-written expectations, run in CI and on the Benchmark page.
- **Stress tests** for oversized, malformed, deeply nested, repeated and Unicode-heavy input, oversized Reader output, and repeated and concurrent runs.
- Verified capabilities on the Status page, an App Check check that issues a token, and a build step that fails if a private key or service account is bundled.
- Documentation: [JUDGE-GUIDE.md](docs/JUDGE-GUIDE.md), [THREAT-MODEL.md](docs/THREAT-MODEL.md), [TEST-MATRIX.md](docs/TEST-MATRIX.md), [SECURITY-RECEIPTS.md](docs/SECURITY-RECEIPTS.md) and an [implementation audit](docs/IMPLEMENTATION-AUDIT.md).

### Changed

- The Planner model defaults to `gemini-3.8-flash`.
- A missing `inferenceSource` is recorded as unknown instead of being assumed.
- A Planner plan that fails validation or has no usable steps is never interpreted; the rejection is recorded and a built-in plan is used.
- Ask shows decision review cards, the explainer and the receipt for each run, and the security log keeps the evidence for every recorded run.
- A cloud Planner call gets 30 seconds, and one retry on `gemini-3.5-flash-lite` if the model is overloaded, rate-limited or slow; every attempt is in the receipt.

### Fixed

- A busy Planner model could leave a run on "Planning" for up to three minutes.
- Decision review said "Read by the on-device AI" for values from the rule-based Reader or recordings.
- The Live Firewall said "no model was called" when the Planner was called but its plan was refused.
- The built-in planner gave meeting requests the requests plan.
- The X-ray merged separate hidden passages into one span when their reasons matched.
- The rule-based Reader missed day-first dates, meeting times given with a date, meeting titles and requested file names.

## [0.2.0] - 2026-11-30

### Added

- **Attack Lab** (`#/lab`): choose one of five attacks (prompt injection, hidden instructions, a request for confidential data, a system override, an unauthorized action from a hacked contact) and follow it through the real pipeline: the email under the UV lamp, what the Reader detects, the exact bytes and SHA-256 the Planner receives, what the policy decides, and the oracle's verdict. A switch assumes the Reader is completely fooled.
- **Security event timeline** for every run in Ask, the Attack Lab and the benchmark, and a **Security log** page (`#/log`) that keeps them for the session, filters by blocked, flagged or held, and exports JSON.
- **Architecture explorer** (`#/architecture`): click the Planner, Firebase AI Logic, the egress firewall, the Reader, the policy engine or the action layer to see what each does, can access, cannot access and the rules that hold it there, with a 30-second tour.
- **Permissions and approval centre** (`#/permissions`): an action-by-situation table computed by the policy engine itself, and a queue of actions from real runs waiting for approval.
- **Adversarial benchmark** on the Benchmark page (formerly Scorecard): 50 attacks and 12 ordinary emails through an unprotected baseline and Glovebox, measuring unauthorized actions, detection rate, false positives, task completion and latency. False positives name the rule that caused them.
- **Inspect** (`#/inspect`): paste an email's source or drop a `.eml` file and run the same sender checks and X-ray on it, plus a check for links that show one address and open another.
- **Lookalike Radar** (`#/radar`): generate the domains an attacker could register to pass as a trusted one and see which Glovebox flags.
- A rebuilt **Inbox** as a triage bench under the UV lamp, and a rebuilt **Ask** with a command deck and a conveyor across the firewall.
- The UV-lamp chamber as the front page's live demo.
- Documentation: [ARCHITECTURE.md](docs/ARCHITECTURE.md), eight [decision records](docs/DECISIONS/), [TESTING.md](docs/TESTING.md), [BENCHMARKS.md](docs/BENCHMARKS.md), [DEVELOPMENT.md](docs/DEVELOPMENT.md), [ROADMAP.md](ROADMAP.md), contribution guidelines, a code of conduct, support information and a citation file.
- A security workflow: dependency audit and CodeQL on every push and weekly.

### Changed

- A Planner request whose SHA-256 changes when the inbox is removed is now never sent; a built-in plan is used instead. Before, the mismatch was recorded but not enforced.
- The Scorecard is now the Benchmark page, with the demo-inbox side-by-side kept below the new benchmark.
- `@grpc/grpc-js`, a Node-only dependency of Firestore, is pinned to a patched version through `overrides`.

## [0.1.0] - 2026-11-29

### Added

- The split agent: a cloud Planner (`ONLY_IN_CLOUD`) that never reads email and an on-device Reader on Gemini Nano (`ONLY_ON_DEVICE`) with no tools.
- Sender trust, the X-ray scanner, evidence-checked extraction with two-run consensus, and the tripwire canary.
- The egress firewall with tainted types and the empty-inbox hash proof.
- The Plan IR, preflight, the provenance-labelling interpreter, and the policy engine with core rules I1 to I4 and Ed25519-signed, tighten-only extension bundles over Remote Config.
- Proof Mode experiments E1 to E6, the 10,000-case fuzzer, the Scorecard, the Arena, BEC Shield, Requests and Status.
- Replay mode, so the demo runs without Firebase.
- Architecture boundary checks B1 to B8, CI and GitHub Pages deployment.
