# Changelog

All notable changes to Glovebox are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Until 1.0.0, a minor version may change behaviour.

## [Unreleased]

Nothing yet.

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
