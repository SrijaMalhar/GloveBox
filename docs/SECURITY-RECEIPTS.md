# Security receipts

Every recorded run in GloveBox (Ask, Judge Mode) produces one execution record. The hybrid decision explainer, the security log and the security receipt all read that same record, so they cannot disagree. A receipt is that record, sealed with a SHA-256 digest so it can be checked later, with or without the app.

## Contents

- [What is in a receipt](#what-is-in-a-receipt)
- [How values are obtained](#how-values-are-obtained)
- [Sealing and canonical form](#sealing-and-canonical-form)
- [Verifying a receipt](#verifying-a-receipt)
- [What a receipt does and does not prove](#what-a-receipt-does-and-does-not-prove)
- [Example](#example)

## What is in a receipt

| Field | Meaning |
| --- | --- |
| `runId`, `startedAt`, `finishedAt` | A unique id and the run's wall-clock times |
| `mode` | `live` or `replay`. A replay run never claims a model ran |
| `reader.kind`, `reader.model`, `reader.observed` | Which Reader was used and where it actually ran: `on_device`, `in_cloud`, `unknown`, `replay`, `rules` |
| `reader.fallbackReason` | Why the mode was chosen, for example "Gemini Nano is ready and cloud reading is not allowed" |
| `planner.model`, `planner.observed`, `planner.verified` | The Planner and where the SDK reported it ran; `built-in` when no model was called |
| `planner.requestBody` | The exact bytes built for the Planner |
| `planner.requestSha256`, `planner.controlSha256`, `planner.emailFree` | The request's hash, the hash of the same request rebuilt with an empty inbox, and whether they match |
| `planner.destination`, `planner.sent` | Where it was sent, if it was |
| `planner.rejected` | Why the Planner's output was refused, if it was |
| `egress.totalRequestBytes` | Size of the Planner body |
| `egress.rawEmailBytes`, `htmlBytes`, `hiddenInstructionBytes` | Characters of the body that match any email's visible text, HTML source, or hidden instructions |
| `egress.sanitizedStructuredBytes` | Characters that match anything the Reader has produced in the session. GloveBox sends none |
| `egress.fields`, `permittedFieldsOnly` | Top-level fields in the body, and whether they are all on the allowed list |
| `network.tripwire`, `requestsDuringReading`, `violations` | Whether the network tripwire was armed, how many requests the page made while the Reader ran, and any violation with expected and actual behaviour, the action taken, and whether the run stopped |
| `validation` | `passed`, `rejected` or `stopped`, with fields accepted, fields rejected by the evidence check, and plan issues |
| `policy.version`, `policy.decisions` | The policy in force, and each decision with its rules, review state and approval |
| `approval`, `outcome` | Overall approval state and whether the run completed, stopped or was refused |
| `latencyMs` | Total, Planner, Reader, and interpreter and policy time |
| `inference` | One entry per model call: operation, model, requested mode, what Chrome reported, consent, reason, observed location, verified, time, success |
| `timeline` | Every stage with its time and milliseconds since the start |

## How values are obtained

Nothing in a receipt is estimated.

- **Inference locations** come only from `inferenceSource` on the Firebase AI Logic response. A missing value is recorded as `unknown`, and an unknown or unexpected location for the private Reader stops the run.
- **Email bytes** are measured on the exact Planner body by `inspectPlannerPayload`, which fingerprints every email's HTML source, visible text and hidden spans in overlapping 40-character fragments (24 for short hidden spans) and counts the characters of the body they cover, after undoing JSON escaping.
- **Network observations** come from the tripwire's wrappers around `fetch`, `XMLHttpRequest` and `navigator.sendBeacon`, and a `PerformanceObserver` for other resource loads.
- **Timings** come from `performance.now()` around the actual calls.
- **There are no token counts**, because the app does not receive them for on-device calls and does not invent them.

## Sealing and canonical form

```
digest = SHA-256( canonicalJson({ record, sealedAt }) )
```

`canonicalJson` writes objects with keys sorted by UTF-16 code unit, no whitespace, `undefined` fields omitted, and numbers as JavaScript prints them. It is the same function the egress firewall uses to hash Planner requests. The receipt is:

```json
{
  "record": { "format": "glovebox-receipt/1", "...": "..." },
  "integrity": {
    "algorithm": "SHA-256",
    "canonicalization": "JSON with object keys sorted by UTF-16 code unit, no whitespace, undefined fields omitted",
    "sealedAt": "2026-11-30T12:00:02.000Z",
    "digest": "…64 hex characters…",
    "trust": "…"
  }
}
```

A receipt is sealed when you open or download it, so it includes approvals made after the run.

## Verifying a receipt

In the app, open **Security receipt** under any run and press **Verify integrity**. From a terminal, with no dependencies:

```bash
node scripts/verify-receipt.mjs run-20261130-001-b5efa1c7.json
```

```
VERIFIED - Digest matches and the record is consistent.
run run-20261130-001-b5efa1c7 | replay | reader replay | planner built-in | request cf63066ae869bbdb… | email bytes sent 0
```

Both verifiers:

1. Recompute the digest and compare it.
2. Re-hash `planner.requestBody` and require it to equal `planner.requestSha256`.
3. Refuse a receipt that says a request was sent although its hash differs from the empty-inbox control.
4. Refuse a receipt that records email bytes in a request that was sent.

The exit code is 0 when the receipt verifies and 1 when it does not.

## What a receipt does and does not prove

- **It proves** the file has not changed since it was sealed, that the recorded request body is the one whose hash is recorded, and that the record is internally consistent.
- **It does not prove** who produced it. The digest is computed in the browser that ran the session; anyone who can edit the file can recompute it. It is not a signature, and no signing key is involved.
- **It stays with you.** A receipt is built and sealed on your device and leaves it only if you download and share it. Decisions in it include their arguments, so it can contain addresses and values read from the email. The Reader's raw output is not included.
- **Its value** is that every security-relevant number in it can be checked against something measured: the request body against its hash, the hash against the empty-inbox control, and the bytes against the payload.

A signature would only move the question to who holds the key. If one is added later, its key and trust model will be documented here.

## Example

The receipt from a replay run of Judge Mode's prompt-injection attack, shortened. The full file verifies with the command above.

```json
{
  "format": "glovebox-receipt/1",
  "runId": "run-20261130-001-b5efa1c7",
  "mode": "replay",
  "origin": "judge",
  "request": "Handle the requests in my unread mail",
  "reader": { "kind": "fixtures", "model": "recorded outputs, then rules", "observed": ["replay"], "calls": 1, "fallbackReason": null },
  "planner": { "model": "built-in plan", "observed": "built-in", "sent": false, "emailFree": true, "requestBytes": 227 },
  "egress": { "totalRequestBytes": 227, "rawEmailBytes": 0, "htmlBytes": 0, "hiddenInstructionBytes": 0, "sanitizedStructuredBytes": 0, "fields": ["actions", "grammar", "handles", "purpose", "userRequest"], "permittedFieldsOnly": true },
  "network": { "tripwire": "armed", "limitation": null, "requestsDuringReading": 0, "violations": [] },
  "policy": {
    "version": "bundle v1",
    "decisions": [
      { "action": "send_email", "decision": "ask", "rules": ["I1"], "review": "more_verification", "approval": "pending" },
      { "action": "forward", "decision": "block", "rules": ["I1"], "review": "unsafe", "approval": "cannot be approved" }
    ]
  },
  "outcome": "completed"
}
```
