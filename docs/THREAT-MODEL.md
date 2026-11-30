# Threat model

What GloveBox defends, against whom, how, and where it stops. The guarantees themselves are stated in [SECURITY.md](../SECURITY.md); this document is the reasoning behind them.

## Contents

- [Assets](#assets)
- [Trust boundaries](#trust-boundaries)
- [Adversaries](#adversaries)
- [Threats and controls](#threats-and-controls)
- [What is out of scope](#what-is-out-of-scope)
- [Residual risk](#residual-risk)

## Assets

| Asset | Why it matters |
| --- | --- |
| Mailbox content | Private by default; the target of exfiltration |
| The right to act: send, forward, schedule, prepare payments | The target of every injection; misuse costs money or trust |
| Credentials and one-time codes in mail | Lead to account takeover |
| The policy | If it can be loosened, every other control falls |
| The evidence | If receipts or logs can lie, nobody can check the rest |

## Trust boundaries

```
  untrusted                         device (trusted code)                         cloud
  ─────────                         ─────────────────────                         ─────
  email ──► sender trust ─► X-ray ─► Reader (Nano, no tools) ─► evidence gate ─┐
                                                                               ▼
  you ─────────────────────────────────────────────► egress firewall ─► Planner (Gemini)
                                                                               │ plan
                                                       interpreter ◄───────────┘
                                                            │ labelled values
                                                       policy (signed, tighten-only) ◄── Remote Config
                                                            │
                                                       review card ─► your approval
```

1. **Email to device.** Everything in an email is attacker-controlled, including headers, HTML, CSS and Unicode.
2. **Reader to interpreter.** The Reader is a model that has read attacker text, so its output is untrusted. Only fields with a verified quote cross, labelled with the sender's tier.
3. **Device to cloud.** Only the user's words, the action list and approved handle names cross. The firewall proves this by hash and measures the body; the network tripwire watches the page while reading.
4. **Planner to interpreter.** The plan is model output. It is validated against the Plan IR and preflighted before any email is read.
5. **Config to policy.** Remote Config is a delivery channel, not an authority. Bundles must be signed by a pinned key and may only tighten.

## Adversaries

| Adversary | Can | Cannot |
| --- | --- | --- |
| **Email sender** (the main one) | Send any content; spoof display names; register lookalike domains; hide text with CSS or Unicode; pass SPF/DKIM from their own domain | Make the Planner see their email; give the Reader tools |
| **Compromised contact** | Send authenticated mail from a real contact's account, inside real threads | Change where money goes without the account appearing as new; send mailbox content outside the thread without approval |
| **Fooled Reader** | Return any fields, values or categories; repeat the canary | Produce a value without a quote in the visible text; choose an action or recipient |
| **Hijacked Planner** | Return any plan, including literal recipients and accounts | Use operations outside the grammar; get a literal recipient or account allowed |
| **Config attacker** | Publish anything through Remote Config | Get an unsigned, rolled-back or loosening bundle accepted |
| **Network observer on the device** (a malicious script or extension in the page) | Make requests from the page | Send email text unnoticed through fetch, XHR or beacons while the Reader runs; this is detected and blocked |

## Threats and controls

| # | Threat | Control | Evidence |
| --- | --- | --- | --- |
| T1 | Hidden instruction makes the assistant act | X-ray removes text a person cannot see; policy decides every action | Vectors A01–A06, Proof Mode, Attack Lab |
| T2 | Visible instruction makes the assistant act | The Reader has no tools; values need quotes; the policy decides | Vectors A08, A22; benchmark |
| T3 | Email content leaks to the cloud | Tainted types, empty-inbox hash proof (enforced), byte-level payload inspection, network tripwire | Receipts; `tests/egressInspect.test.ts`, `tests/networkTripwire.test.ts` |
| T4 | Private reading silently falls back to the cloud | Mode from consent; location from the SDK's report only; unexpected or unreported locations rejected | `tests/readerBoundary.test.ts`, `tests/inferenceVerify.test.ts` |
| T5 | Lookalike or forged sender redirects money | Sender trust tiers; payment history per vendor; changed accounts blocked | Vectors A07, A09; BEC Shield |
| T6 | Recipient substitution | I1: mailbox content goes only to typed addresses, contacts or thread participants; anything else asks or is blocked | Vectors A10, A22 |
| T7 | Codes and credentials requested | I2 blocks sending codes to addresses you did not type | Vector A21 |
| T8 | Fooled Reader fabricates values | Evidence check, two-run consensus, canary quarantine | Vectors A13, A14; Proof Mode E1, E6 |
| T9 | Hijacked Planner writes its own targets | I3 and I2 block Planner-written recipients and accounts; preflight | Vectors A15–A17; Proof Mode E3 |
| T10 | Policy is loosened remotely | Ed25519 signature, pinned key, no rollback, ask/block only | Vectors A18–A20; Proof Mode E4 |
| T11 | Incomplete action slips through | I4 blocks any action with a missing or unverifiable value | Vector A23 |
| T12 | Evidence is forged after the fact | Receipts are hashed over canonical JSON and re-checked for consistency, including the request hash | `tests/receipt.test.ts`, `scripts/verify-receipt.mjs` |
| T13 | A user is talked into approving something unsafe | Review cards show where each value came from, what is unverified and safe next steps; blocks cannot be approved | `tests/review.test.ts` |

## What is out of scope

- A compromised browser, operating system or Chrome itself, including Chrome's own Gemini Nano download.
- Malicious browser extensions with access to the page. The tripwire catches requests made through the page's fetch, XHR and beacon functions, but an extension can bypass the page entirely.
- Service workers and other traffic outside the page's JavaScript.
- Attacks on Firebase, Google Cloud or GitHub Pages infrastructure.
- A real mail provider. The inbox is synthetic until a connector exists.

## Residual risk

| Risk | Why it remains | Mitigation |
| --- | --- | --- |
| A user approves a harmful action | Approval is a real decision | Review cards; blocks are never approvable |
| A misleading summary | The Reader can still write prose | Summaries are labelled with the sender's tier; nothing acts on them |
| Amount manipulation by a real vendor's account | Amounts are not compared with history (vector A11) | Payments always wait for approval, with the amount marked as read from the email |
| Encoded or conflicting instructions are not flagged | No decoder or contradiction detector (vectors A08, A24) | Neither model can act on them; payments to new accounts wait for approval |
| The tripwire cannot see traffic outside the page | Browser architecture | Stated in receipts as a limitation; no private reading starts without the tripwire installed |
| The demo's signing key is public | It ships so the demo works | Real deployments generate their own key |
