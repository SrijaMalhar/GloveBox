# Roadmap

What is done, what is next, and what is known not to work yet. Dates are intentions, not promises.

## Done

- [x] Split agent: cloud Planner that never reads, on-device Reader that never acts
- [x] Sender trust, X-ray, evidence checks, consensus and tripwire
- [x] Egress firewall with tainted types and an enforced hash proof
- [x] Policy engine with core rules I1 to I4 and signed, tighten-only bundles
- [x] Proof Mode, fuzzer, Arena, BEC Shield, Inspect, Lookalike Radar
- [x] Attack Lab, security event timeline and log, architecture explorer, permissions and approval centre
- [x] Adversarial benchmark with detection, false positives, task completion and latency
- [x] Architecture documentation, decision records, testing and benchmark reports

## Next

- [ ] **Gmail connector.** Read chosen messages with `gmail.readonly` into the existing provider-neutral `Email` type. The security core does not change. Designed in [docs/GMAIL-INTEGRATION.md](docs/GMAIL-INTEGRATION.md); not shipped until it can be tested end to end.
- [ ] **Live-model benchmark.** Run the adversarial benchmark against Gemini Nano and the cloud Planner, not just deterministic stand-ins, and publish the results with model versions.
- [ ] **Per-organisation signed policies.** More than one pinned key, with a rule set per organisation.
- [ ] **Richer Plan IR.** Conditionals over verified fields ("if the amount is over 5,000, ask the finance contact").
- [ ] **A standalone benchmark package.** Publish the attack generator and oracle so other email agents can be measured the same way.
- [ ] **Coverage in CI.** Measure coverage and publish a real badge.
- [ ] **Lint in CI.** Add a linter and a formatting check alongside the type and boundary checks.

## What's next

- **Gemini Nano and the action gateway inside Glovebox Shield.** Move the extension from checks that need no model to the on-device Reader and the Zero-Trust Action Gateway, with a "Safe to reply" or "Blocked by policy" gate beside Gmail's Reply and Send, and still no email egress.
- **Real sender proof from Gmail.** Gmail's page does not show raw headers. A read-only Gmail connection would fetch them so SPF, DKIM and DMARC results feed the Vendor Trust Record and Lookalike Radar ([design](docs/GMAIL-INTEGRATION.md)).
- **Passkey-signed approvals.** Require a WebAuthn passkey for high-risk actions (bank-detail changes, invoice payments, external forwards), with the signature bound to the SHA-256 of the exact approved payload.
- **Native mobile companions.** Android with Gemini Nano and iOS with Apple Foundation Models, both through Firebase AI Logic, sharing `shared/test-vectors.json` and syncing only sanitized intents and receipts.
- **An open prompt-injection benchmark.** Grow the Attack Lab and Arena into a public, reproducible comparison of on-device and cloud models against the shared vectors.

## Later

- [ ] Other providers' `Authentication-Results` (Outlook, Fastmail) configured out of the box
- [ ] An accessibility audit with a screen reader on every page
- [ ] Persist the security log across sessions, on the device only

## Known limitations

These are also listed in [SECURITY.md](SECURITY.md#known-limitations).

- **The inbox is synthetic.** There is no real mailbox connection yet.
- **Approval is a real decision.** A user who approves a bad action can still cause harm. Decision cards show the source of every argument to make that choice informed.
- **The Reader can mislead in prose.** It cannot act, but it can write a misleading summary.
- **Lookalike detection is heuristic.** The recipient and payment guarantees do not depend on it.
- **On-device inference needs desktop Chrome** with Gemini Nano. Elsewhere the Reader falls back to rules unless the user consents to the cloud Reader.
- **The demo's signing key is public.** Real deployments must generate their own.
