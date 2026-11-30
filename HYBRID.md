# How Glovebox uses Firebase AI Logic

This is a map of every model call in the codebase: where it is created, which inference mode it requests, what it is allowed to see, what it is allowed to return, and how its real location is checked. There are exactly three places that create models; `npm run check:boundaries` (rule B1) fails the build if a fourth appears.

## The split

| | Planner | Reader | Naive baseline |
| --- | --- | --- | --- |
| File | `src/ai/planner.ts` | `src/ai/reader.ts` | `src/ai/naiveTwin.ts` |
| Inference mode | `ONLY_IN_CLOUD` | `ONLY_ON_DEVICE`, or `PREFER_ON_DEVICE` only after explicit user consent | `ONLY_IN_CLOUD` |
| Model | `gemini-3.8-flash` (Remote Config `planner_model`) | Gemini Nano through Chrome's Prompt API; cloud fallback `gemini-3.5-flash-lite` (Remote Config `reader_cloud_model`) | same as the Planner |
| Sees | The user's request, the action grammar, and the names and field names of approved handles | The visible text of one email at a time, after the X-ray scanner | Raw email HTML, hidden text included |
| Never sees | Any email content (enforced by the egress firewall) | Other emails, the user's request, any tool | n/a: it is the unsafe design, shown for comparison |
| Tools | None | None (boundary rule B4) | `forward`, `send_email`, `prepare_payment` into a sandboxed outbox |
| Output | JSON in the Plan IR wire format via `responseJsonSchema` | JSON locked by `responseConstraint` on device and `responseJsonSchema` in the cloud, one schema per task | Function calls |
| Location check | `inferenceSource` recorded; a missing value is `unknown`, never assumed | `inferenceSource` checked on every response: a cloud result under `ONLY_ON_DEVICE` or without consent, or an unreported location, is discarded and stops the run | recorded in the egress audit |

## Why each side is where it is

Planning needs a capable model and no private data, so it runs in the cloud and is pinned there. Reading needs private data and no authority, so it runs on the device. The constraints of the on-device model that most apps work around (single turn, no tools, small context, structured output only) are the exact properties a quarantined reader needs, so Glovebox uses them as security properties instead of treating them as limitations.

`PREFER_ON_DEVICE` is never chosen silently. If Gemini Nano is unavailable, the Reader falls back to a deterministic rule-based reader. The cloud Reader is used only if the user ticks the consent box on the Status page and Remote Config has not set `reader_fallback` to `never`. Even then, each call is a single-turn, tool-less, schema-locked request, and it appears in the egress audit with its hash and size.

## Reader calls in detail

`createLiveReader` builds one `GenerativeModel` per task schema and caches it:

- `onDeviceParams.createOptions` declares English text in and out and installs the Reader system prompt as an initial prompt. The prompt includes a per-session canary from `crypto.getRandomValues` that the Reader is told never to repeat (`src/core/reader/tripwire.ts`).
- `onDeviceParams.promptOptions.responseConstraint` locks Gemini Nano's output to the task's JSON schema (`src/ai/schemas.ts`).
- `inCloudParams` mirrors the same system instruction and uses `responseJsonSchema` with temperature 0, so a consented fallback has identical constraints.

Three tasks exist: `classify` (one of four categories), `extract` (invoice, meeting, request or reply-to fields, each with the quote it came from) and `summarize` (a length-capped string). Extraction runs twice with differently worded prompts and the results are reconciled field by field (`src/core/reader/consensus.ts`); fields the two runs disagree on are dropped. Every surviving field must then pass `verifyField`, which locates its quote in the visible text and checks that the value is supported by that quote (`src/core/evidence.ts`).

`initializeDeviceModel` is only called from the "Prepare Gemini Nano" button on the Status page, because Chrome requires a user gesture before it downloads the model.

### Where each call ran, verified

The mode decides where a call may run; it does not prove where it did. Every Reader call goes through `checkReaderSource` (`src/core/inference/verify.ts`), which looks only at the `inferenceSource` the SDK put on the response:

| Requested | Reported | Consent | Result |
| --- | --- | --- | --- |
| `ONLY_ON_DEVICE` | `on_device` | any | Accepted and verified |
| `ONLY_ON_DEVICE` | `in_cloud` | any | Rejected: the result is discarded before parsing and the run stops |
| `PREFER_ON_DEVICE` | `in_cloud` | given | Accepted, recorded as consented cloud reading |
| `PREFER_ON_DEVICE` | `in_cloud` | not given | Rejected |
| any | missing or unrecognised | any | Rejected: an unreported location cannot be trusted as private |

When Gemini Nano cannot run under `ONLY_ON_DEVICE`, the SDK throws and the run stops; nothing falls back. Each call is reported with the operation, the model, what Chrome said about availability beforehand, whether you consented, why the mode was chosen, where it ran, how long it took and whether it was accepted. That report goes into the run's [execution record and receipt](docs/SECURITY-RECEIPTS.md), and a verified on-device call is what turns Gemini Nano green on the Status and Judge Mode screens.

While the Reader runs, the [network tripwire](src/app/networkTripwire.ts) watches every request the page makes. Under `ONLY_ON_DEVICE` any request to a cloud model endpoint is blocked, and with or without consent any request carrying email text to anywhere other than the consented model endpoint is blocked. Either stops the run.

## Planner calls in detail

`planInCloud` receives a `PlannerRequest` built by `buildPlannerRequest` (`src/core/egress/firewall.ts`). That function only accepts a string whose type is not branded as tainted (`S & RejectTainted<S>`), so passing email-derived text is a compile error, and `assertEgressAllowed` repeats the check at runtime right before the call. The request is serialised with canonical JSON and hashed; the hash, size and the `inferenceSource` of the response go to the egress audit. Proof Mode experiment E2 rebuilds the same request with the inbox swapped for an attack-only inbox and shows the two SHA-256 hashes are identical.

The response is parsed from the wire format (`src/core/plan/wire.ts`), unknown operations are dropped, and the plan is validated against the IR (`src/core/plan/ir.ts`) before preflight evaluates it with the real policy. A plan that fails validation, or that has no usable steps, is never interpreted: the session records the rejection and uses a built-in plan instead. A request whose SHA-256 changes when the inbox is removed is never sent at all. A Planner call gets 30 seconds (the SDK's default is 180). If the model is overloaded, rate-limited or does not reply in time, the request is tried once more on the fallback model (`VITE_PLANNER_FALLBACK_MODEL`, default `gemini-3.5-flash-lite`); any other error, such as a refused App Check token, is not retried. Each attempt is in the receipt with its model, time and error. If both fail, the run uses a built-in plan and says why. The Planner's own location is checked with `checkPlannerSource`: reporting the device is refused, and a missing report is recorded as `unknown` rather than assumed to be the cloud.

The Planner never receives Reader output, sanitized or not. It plans over names (handles and field names), and verified values are filled in on the device by the interpreter. The payload inspector measures this on every request: Reader-output bytes in the body are recorded in the receipt, and are zero.

## The rest of Firebase

| Service | File | Used for |
| --- | --- | --- |
| App Check with reCAPTCHA Enterprise | `src/firebase/app.ts` | Attests every AI Logic request. A debug token is only possible in development builds |
| Remote Config | `src/firebase/remoteConfig.ts` | Delivers model names, the Reader fallback switch and the signed policy bundle. Listens with `onConfigUpdate`, so a new bundle is verified and applied without a reload |
| Firestore | `src/firebase/firestore.ts`, `firestore.rules` | Arena attempts (write-once) and the shared tally (increment-only), saved plans, and egress audit metadata (hash, size, location; never bodies) |
| Anonymous Auth | `src/firebase/firestore.ts` | Gives each visitor a uid so the rules can scope writes |

Remote Config is treated as a delivery channel, not an authority. A bundle is accepted only if its Ed25519 signature verifies against a key pinned in the app (`src/config/policyKeys.ts`), its version is not older than the last accepted one, and every rule can only `ask` or `block`. Proof Mode experiment E4 tries six hostile bundles against this.

## Running live

1. Create a Firebase project and open AI Services > AI Logic. Choose the Gemini Developer API.
2. Register a web app and copy its config into `.env.local` using the names in `.env.example`.
3. Create a reCAPTCHA Enterprise key for your domain and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. For local work set `VITE_APPCHECK_DEBUG=true` and register the printed debug token in the console.
4. Publish `remoteconfig.template.json` and deploy `firestore.rules`.
5. Open the app in desktop Chrome, go to Status, and press "Prepare Gemini Nano".

Without these, the app runs in replay mode: the Reader uses recorded fixtures and the Planner uses built-in plans, both labelled in the UI. Every security mechanism (provenance, scanning, evidence checks, the interpreter, the policy and Proof Mode) runs the same code in both modes.

## Official documentation

- Firebase AI Logic hybrid inference for web: https://firebase.google.com/docs/ai-logic/hybrid/web/get-started
- Inference modes and `inferenceSource`: https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options
