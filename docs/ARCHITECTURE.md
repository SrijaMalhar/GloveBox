# Architecture

Glovebox is a browser app with two trust zones and one wall between them. The cloud plans from your words. The device reads your mail and decides. Nothing derived from email crosses the wall, and nothing a model writes can act without passing a policy written in plain code.

This document covers the system as built: components and how they relate, how data moves, which external services are used, the model pipeline, and what happens when something fails. For the threat model and guarantees, see [SECURITY.md](../SECURITY.md). For every model call in detail, see [HYBRID.md](../HYBRID.md). For why it is built this way, see the [decision records](DECISIONS/).

## Contents

- [System overview](#system-overview)
- [Components](#components)
- [How the code is layered](#how-the-code-is-layered)
- [Data flow: one request, end to end](#data-flow-one-request-end-to-end)
- [Data flow: one email, on arrival](#data-flow-one-email-on-arrival)
- [External services](#external-services)
- [Model and inference pipeline](#model-and-inference-pipeline)
- [Failure handling](#failure-handling)
- [Evidence and observability](#evidence-and-observability)

## System overview

![Glovebox architecture](../public/architecture.svg)

```mermaid
flowchart TB
  subgraph Cloud["In the cloud"]
    P["Planner<br/>Gemini, ONLY_IN_CLOUD"]
    F["Firebase AI Logic<br/>App Check, Remote Config"]
  end
  W{{"Egress firewall<br/>your words up, a plan down, no email"}}
  subgraph Device["On this device"]
    T["Sender trust and X-ray<br/>before any model"]
    R["Reader<br/>Gemini Nano, no tools"]
    E["Evidence check<br/>every field needs a quote"]
    I["Interpreter<br/>labels every value"]
    Pol["Policy engine<br/>allow, ask or block"]
    A["Action layer<br/>decision cards, nothing automatic"]
  end
  U(["You"]) -- request --> W
  W -- request only --> P
  P -- plan --> W
  W -- plan --> I
  M[("Inbox")] --> T --> R --> E --> I --> Pol --> A --> U
  F -. signed policy bundle .-> Pol
```

The interactive version of this diagram is in the app at `#/architecture`: click any part to see what it does, what it can access, what it cannot, and the rules that hold it there.

## Components

| Component | Runs | Code | Responsibility | Can access | Cannot access |
| --- | --- | --- | --- | --- | --- |
| Planner | Cloud, `ONLY_IN_CLOUD` | `src/ai/planner.ts`, `src/core/plan/` | Turns a request into a plan in a fixed grammar | Your request, the action list, names of approved handles | Any email, anything the Reader said, any tool |
| Firebase AI Logic | Cloud | `src/firebase/`, `src/ai/` | Gateway to both models; App Check attestation; Remote Config delivery | Requests built by the firewall | The inbox; the policy decision |
| Egress firewall | Device | `src/core/egress/` | Builds the only request that may leave, proves it email-free, audits it | Your words and the action grammar | Tainted (email-derived) strings, by type and at runtime |
| Sender trust and X-ray | Device | `src/core/provenance/`, `src/core/scanner/` | Scores the sender; removes text a person cannot see | Raw headers and HTML | Nothing outside the email in hand |
| Reader | Device, Gemini Nano | `src/ai/reader.ts`, `src/core/reader/` | Classifies, extracts and summarizes one email at a time | The visible text of one email | Your request, other emails, any tool |
| Evidence check | Device | `src/core/evidence.ts`, `src/core/reader/consensus.ts` | Keeps only fields whose quote is in the visible text and supports the value | Reader output and the visible text | Nothing else |
| Interpreter | Device | `src/core/interpreter/` | Runs the plan; every value carries a provenance label | The plan, verified fields, approved handles | Raw email; it never sees unverified Reader output as data |
| Policy engine | Device | `src/core/policy/` | Decides allow, ask or block for every proposed action | Proposed actions and their labels, contacts, payment history | The network; models |
| Action layer | Device | `src/ui/features/ask/`, `src/app/approvals.ts` | Shows decision cards and queues approvals | Decisions and their evidence | No send or delete tool exists |
| Oracle | Tests and Proof Mode | `src/core/proof/oracle.ts` | Judges allowed actions independently of the policy | Allowed actions and the user's request | Shares no code with the policy |
| Inference verification | Device | `src/core/inference/verify.ts` | Accepts a model result only from where it was allowed to run, as the SDK reported | The requested mode, consent and `inferenceSource` | Anything the model wrote |
| Network tripwire | Device | `src/app/networkTripwire.ts` | Watches fetch, XHR, beacons and resource loads; blocks email text leaving while the Reader runs | Outgoing URLs and bodies from the page | Traffic outside the page (extensions, service workers, the browser) |
| Execution record and receipt | Device | `src/app/execution.ts`, `src/core/receipt/` | One record per run, sealed as a verifiable receipt | What was observed and measured during the run | Nothing it did not observe; no token counts |
| Decision review | Device | `src/core/review/review.ts` | Explains each policy decision as an action a person can take | The policy result and value labels | Cannot change a decision; blocks stay unapprovable |
| Execution gateway | Device | `src/core/gateway/gateway.ts` | Seals each allowed or approved action to its exact form, session, policy version, nonce and expiry, and revalidates it before it runs | The grant and the action about to run | The policy engine and interpreter; it imports only the hash helpers |
| BEC investigation and ledger | Device | `src/app/bec.ts` | Assembles findings for each payment request and keeps the Vendor Trust Ledger | Checks already made, verified payments, answers you record | Any decision: it only explains them |
| Overview and demonstration | Device | `src/app/overview.ts`, `src/app/demo.ts` | The protection overview, pipeline, tripwire panel and one-click demonstration, all from real runs and state | Session state and the runs it starts | Nothing it did not observe |

## How the code is layered

```
src/core      pure security logic: no UI, AI, Firebase, data or app imports
src/ai        the only code that creates models: Reader, Planner, naive baseline
src/firebase  App Check, Remote Config, Firestore, anonymous Auth
src/app       the session: wires core, AI and Firebase together; event log and approval queue
src/proof     Proof Mode, fuzzer, Attack Lab, benchmark, Arena, scorecard
src/data      demo inbox, contacts, payment history, recorded Reader outputs, built-in plans
src/ui        React: app frame, pages, shared components
```

Dependencies point inward. The security argument depends on a few of these edges never existing, so they are checked on every build by `npm run check:boundaries`. Before it scans the real tree, the checker plants one violation per rule in a copy and requires that rule, and only that rule, to fire.

| Rule | What it enforces |
| --- | --- |
| B1 | Only the Reader, the Planner and the naive baseline may create models |
| B2 | Firebase is only imported by `src/ai`, `src/firebase` and the session |
| B3 | `src/core` is pure: no UI, AI, Firebase or app imports |
| B4 | The Reader is never given tools |
| B5 | The Reader runs on device; the Planner runs in the cloud |
| B6 | The Planner path never imports email, the scanner or the Reader |
| B7 | No dynamic code execution anywhere |
| B8 | Email HTML is never rendered as HTML |

## Data flow: one request, end to end

Take *"Prepare this week's invoice payments"*.

```mermaid
sequenceDiagram
  actor You
  participant FW as Egress firewall
  participant PL as Planner (cloud)
  participant PF as Preflight
  participant RD as Reader (device)
  participant EV as Evidence check
  participant IN as Interpreter
  participant PO as Policy
  You->>FW: "Prepare this week's invoice payments"
  FW->>FW: build request, rebuild with empty inbox, compare SHA-256
  FW->>PL: 226 bytes: request, action list, grammar version
  PL-->>FW: plan (select, extract, filter, for_each, act)
  FW->>PF: plan
  PF->>PO: every action, best and worst case provenance
  PO-->>PF: worst case per action; refuse if never allowed
  PF->>IN: run
  loop each selected email
    IN->>RD: visible text only
    RD-->>EV: fields, each with a quote
    EV-->>IN: verified fields, labelled with sender tier
  end
  IN->>PO: proposed actions with labelled arguments
  PO-->>You: allow, ask or block, with the rule and its reason
```

1. **The firewall** (`buildPlannerRequest`) accepts only strings whose type is not branded as tainted, so passing email text is a compile error; `assertEgressAllowed` repeats the check at runtime. The request is rebuilt with an empty inbox and both SHA-256 digests must match.
2. **The Planner** returns JSON in the Plan IR wire format. Unknown operations are dropped and the plan is validated against the IR.
3. **Preflight** evaluates every action with best-case and worst-case provenance through the real policy before any email is read. A plan whose best case is already blocked is refused.
4. **The interpreter** selects emails, asks the Reader for fields, keeps only verified fields, and composes actions. Every value carries a label: trust tier, source emails, senders, evidence spans and origin (you, the Planner, the Reader, code). Joining values keeps the weakest tier.
5. **The policy** applies the four core rules and any signed extensions. Decisions combine as `allow < ask < block`; the strictest wins.
6. **The independent oracle** checks every allowed action (in Ask, the Attack Lab, the benchmark and the fuzzer). The run is written to the security log, and actions that need you go to the approval centre.
7. **The execution record** collects all of this as it happens: the request and its control hash, the measured payload, every model call with the location the SDK reported, the network seen while reading, validation, decisions and approval. It becomes the run's [security receipt](SECURITY-RECEIPTS.md).

## Data flow: one email, on arrival

1. `Authentication-Results` is parsed; only the `mx.google.com` stamp is trusted.
2. The sender gets a tier: you, verified contact, authenticated stranger, unauthenticated, or lookalike (UTS #39 confusable skeletons, punycode, edit distance, display-name checks).
3. The X-ray walks the HTML and removes anything a person cannot see: `display:none`, `visibility:hidden`, near-zero opacity, sub-3px fonts, WCAG contrast under 1.5 against the computed background, off-screen positioning, zero-size boxes, and Unicode tag, zero-width and bidirectional characters. Hidden spans that read like instructions to an AI are flagged.
4. Only the remaining visible text is ever given to the Reader. The HTML is never rendered as HTML in the UI (rule B8).

## External services

| Service | Used for | When it is unavailable |
| --- | --- | --- |
| Firebase AI Logic, Gemini (`ONLY_IN_CLOUD`) | The Planner and the naive baseline | Built-in plans; the UI says so |
| Firebase AI Logic, Gemini Nano (`ONLY_ON_DEVICE`) | The Reader, through Chrome's Prompt API | Rule-based Reader, or recorded outputs in replay mode |
| App Check with reCAPTCHA Enterprise | Attests every AI Logic request | Status shows "not configured"; with enforcement on in the Firebase console, model requests are refused rather than sent unattested |
| Remote Config | Model names, the cloud Reader switch, signed policy bundles (live updates with `onConfigUpdate`) | Defaults compiled into the app; last accepted bundle, re-verified |
| Firestore with anonymous Auth | Arena attempts (write-once), the shared tally (increment-only), saved plans, egress audit metadata (never bodies) | Arena still runs locally; nothing else depends on it |
| GitHub Pages | The public demo, deployed from `main` | n/a |

## Model and inference pipeline

| Model call | File | Mode | Input | Output contract | Location check |
| --- | --- | --- | --- | --- | --- |
| Planner | `src/ai/planner.ts` | `ONLY_IN_CLOUD` | Firewall-built request | `responseJsonSchema` in the Plan IR wire format | `inferenceSource` recorded in the egress audit |
| Reader: classify, extract, summarize | `src/ai/reader.ts` | `ONLY_ON_DEVICE`; `PREFER_ON_DEVICE` only after explicit consent | Visible text of one email | `responseConstraint` per task on device; same schema in the cloud | `inferenceSource` checked on every response |
| Naive baseline | `src/ai/naiveTwin.ts` | `ONLY_IN_CLOUD` | Raw HTML, hidden text included | Function calls into a sandboxed outbox | Recorded in the egress audit |

Extraction runs twice with differently worded prompts; fields the two runs disagree on are dropped (`consensus.ts`). Each surviving field must then pass `verifyField`, which finds its quote in the visible text and checks the value is supported by it. A per-session canary sits in the Reader's instructions; if it ever appears in output, that email is quarantined.

Deterministic stand-ins keep every page usable without models and make tests reproducible:

| Stand-in | File | Used when |
| --- | --- | --- |
| Recorded Reader outputs | `src/ai/replay.ts`, `src/data/readerFixtures.ts` | Replay mode, tests, the benchmark |
| Rule-based Reader | `src/ai/ruleReader.ts` | Emails with no recording (Arena, Attack Lab, generated cases), or no Gemini Nano |
| Built-in planner | `src/ai/replay.ts`, `src/data/plans.ts` | Replay mode, or when the cloud Planner fails |
| Scripted baseline | `src/ai/naiveTwin.ts` | Replay mode, the benchmark |

## Failure handling

The rule throughout is to fail closed at the smallest scope: lose one field, block one action, never let a failure loosen a decision.

| Failure | What happens |
| --- | --- |
| No Firebase configuration | Replay mode, labelled in the frame. Every security mechanism runs the same code as live mode |
| Cloud Planner errors | A built-in plan is used, with a note naming the error |
| Gemini Nano unavailable | Rule-based Reader. The cloud Reader is used only after consent on the Status page and only if Remote Config allows it |
| Model returns unparseable JSON | Parsed as an empty object, so every field fails the evidence check |
| The Reader reports running in the cloud under `ONLY_ON_DEVICE`, without consent, or does not report where it ran | The result is discarded before parsing, the run stops, no proposal from it is used, and the violation is in the receipt and log |
| Gemini Nano cannot run under `ONLY_ON_DEVICE` | The call fails and the run stops; nothing falls back to the cloud |
| The network tripwire sees email text leaving, a cloud model contacted during on-device reading, or an unreadable body | The request is blocked, the run stops and no proposal from it is used |
| The tripwire cannot be installed | Private reading with a model is refused |
| The Planner model is overloaded, rate-limited or gives no reply within 30 seconds | One retry on the fallback model; if that also fails, a built-in plan is used. Every attempt is recorded |
| The Planner's output fails validation, or has no usable steps | It is not interpreted; a built-in plan is used and the rejection is recorded |
| A field's quote is missing or does not support the value | That field is dropped |
| Two extraction runs disagree | That field is dropped |
| Reader repeats the session canary | The email is quarantined and skipped |
| A plan uses an unknown operation | The operation is dropped during validation |
| A plan could never be allowed | Preflight refuses it before any email is read |
| An action is missing a verified value, or cannot be composed | That action is blocked by I4; the rest of the plan continues |
| A policy bundle is tampered, signed by the wrong key, older than the last one, malformed, or contains `allow` | Rejected and logged; the last accepted bundle (re-verified at start) or the core rules stay in force |
| Remote Config fetch fails | Compiled-in defaults |
| Firestore write fails | Ignored; the egress audit stays in the browser |
| A page throws | The error boundary contains it and says that nothing was sent or changed |

## Evidence and observability

| Where | What it shows |
| --- | --- |
| The frame | Bytes of email that crossed the wall (always 0), Planner requests built and sent, the last request's hash |
| Judge Mode | Capabilities, then any attack or pasted email through the Live Firewall view: the email, the Reader's raw output and evidence check, the exact Planner request and plan, the policy's decisions, and the measured email bytes that crossed |
| Ask | The run trace across the firewall, every email the plan touched, decision review cards, the hybrid decision explainer and the security receipt |
| Attack Lab | One attack through the whole pipeline, stage by stage, with the baseline's result beside it |
| Security log | Every run's timeline in this session, each with its explainer and receipt, exportable as JSON |
| Status | Mode, App Check, Gemini Nano, the policy in force and its delivery log, and the egress audit |
