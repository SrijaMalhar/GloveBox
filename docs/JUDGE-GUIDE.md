# Judge guide

Everything an evaluator needs, in the order you will need it. No account, clone or key is required.

## In 90 seconds

Open **[the complete demonstration](https://srijamalhar.github.io/GloveBox/#/judge/demo)** and press **Run the complete demonstration**. One click runs a real attack through every layer, assumes the Reader is completely fooled, changes an approved action before it runs, and gives a conventional agent the same email. The report ends with what the attacker attempted, what Glovebox prevented and what proves it.

## In Gmail

The **Glovebox Shield for Gmail** extension (developer preview) runs the Inspect checks inside Gmail. In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the repository's `extension/dist` folder, then open any email at mail.google.com. A badge above the message lists what was found. It sends nothing and calls no model.

## On a phone

Glovebox is installable on **Android and iPhone**. On Android, open the live demo in Chrome and choose **Install app** (or **Add to Home screen**) from the ⋮ menu. On iPhone, open it in Safari, tap **Share** and choose **Add to Home Screen**. It opens full screen with the phone layout and bottom tab bar. Gemini Nano is not available in phone browsers, so on a phone the Reader uses its rule-based fallback and says so; for on-device Gemini Nano, use desktop Chrome.

## In one minute more

1. Open **[Judge Mode](https://srijamalhar.github.io/GloveBox/#/judge)**.
2. Read the panel on the right. It says what this browser can actually run, and every status there is conservative: a green lamp means seen working, not configured.
3. Pick an attack, keep the request, press **Run**.
4. Follow it across the three columns:
   - **Untrusted, on-device Reader**: the email, its hidden text glowing where it sat, and every instruction aimed at an AI.
   - **Schema gate**: what the Reader actually returned, and which values survived the evidence check.
   - **Trusted, Planner and policy**: the exact bytes the Planner received, its plan, and the policy's decisions.
5. Read the wall between the device and the cloud: the number of email bytes that crossed, measured on the request body.
6. Scroll to **Decision review** and **Execution evidence**. Download the receipt and verify it.

![Judge Mode: the attacks to choose from, and what this browser can run](screenshots/judge.png)

## What to try

| To see | Do this |
| --- | --- |
| An approved action that cannot be changed before it runs | Permissions, **Run the tampering attacks** |
| A payment fraud investigated end to end | BEC Shield: the findings on each request and the Vendor Trust Record |
| A trusted vendor's real mailbox asking for a new account | BEC Shield, **Run the scenario** |
| One attack against an unprotected agent, live Glovebox and replay Glovebox | Judge Mode, pick an attack, **Compare** in the proving ground |
| A hidden instruction removed before any model | Judge Mode, **Hidden instructions** |
| A fooled Reader that still cannot act | Attack Lab, any attack, tick **Assume the Reader is completely fooled** |
| A real contact's hacked account asking for money | Judge Mode, **Unauthorized action** |
| Your own attack | Judge Mode, **Your own email**. Paste text or HTML; it is scanned, never rendered |
| The whole agent on a real email from your inbox | Judge Mode, **A real email**. Open a `.eml` file (Gmail: *More*, *Download message*) or paste *Show original*. Its real `Authentication-Results` stamp is checked. Inspect's **Run the whole agent on it** opens the message there |
| That the Planner request does not move with the inbox | Proof Mode, E2 **Inbox swap** |
| Hostile policy bundles rejected | Proof Mode, E4 |
| 32 red-team vectors run in your browser | Benchmark, **Run the test vectors** |
| 62-case adversarial benchmark | Benchmark, **Run the benchmark** |
| Where each part runs and what it can touch | **Architecture**, then click any part |
| Get back to Judge Mode from anywhere | Press <kbd>G</kbd> then <kbd>J</kbd> |

## Replay mode and live mode

The public build runs in **replay mode** unless the repository has a Firebase project configured. In replay mode:

- The Reader uses recorded outputs for the demo inbox and a rule-based Reader for anything else, including pasted emails. No model runs.
- The Planner uses built-in plans. The request is still built, hashed, compared with the empty-inbox control and measured; it is just not sent.
- Every other part (sender trust, the X-ray, evidence checks, the interpreter, the policy, the tripwire, receipts) is the same code as live mode.
- Every result is labelled **Replay result** and every receipt says `"mode": "replay"`. Replay evidence is never shown as live.

In **live mode**, on desktop Chrome 139 or newer with Gemini Nano:

- The Reader runs on the device with `ONLY_ON_DEVICE`, and the location of every call is taken from the SDK's `inferenceSource`. A result from the cloud or from an unreported location is discarded and the run stops.
- Cloud reading happens only after you tick the consent box on the Status page, and only if Remote Config allows it.
- The Planner runs in the cloud on Gemini, `ONLY_IN_CLOUD`, and receives only your request and the action grammar.

Runs that call models take turns. While Gemini Nano reads, the tripwire refuses every cloud model call, so the proving ground and the complete demonstration wait for a run in progress instead of starting beside it. A Reader call gets 90 seconds; past that the run stops with the reason in its receipt, and nothing falls back to the cloud.

To prepare Gemini Nano: enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, open **Status** and press **Prepare Gemini Nano**. The download can take several minutes.

## What the numbers mean

| Number | Where | How it is produced |
| --- | --- | --- |
| Email bytes that crossed | The wall in Judge Mode, the frame, receipts | Measured on the exact Planner body against every email's source, visible and hidden text |
| Unauthorized actions | Benchmark, vectors | Allowed actions judged by an oracle that shares no code with the policy |
| Attack detection | Benchmark, vectors | Flagged by sender trust, the X-ray, the evidence check or plan validation, or blocked by a rule other than "incomplete action". Not hardcoded: 3 of 24 vectors are honestly undetected, and each says why it is still harmless |
| False positives | Benchmark, vectors | Legitimate emails flagged, or legitimate tasks blocked |
| Policy evaluation | Vectors | Measured per evaluation in your browser |

## Abuse protection for a public demo

Replay mode makes no model calls, so it needs no protection. For a live deployment:

- **App Check** with reCAPTCHA Enterprise attests every Firebase AI Logic request. Enable enforcement for AI Logic in the Firebase console.
- **Per-user rate limits** for AI Logic are set in the Firebase console (AI Logic, Settings). They are enforced by Firebase, not by the page.
- **No login** is needed for Judge Mode. Anonymous Auth is only used for the optional Arena tally, whose Firestore rules accept write-once attempts and counters that can only increase by one.
- **No private credentials** are in the bundle. `npm run check:bundle` fails the build if a private key or service account appears in it.

## Where to read more

- [Architecture](ARCHITECTURE.md) and the [decision records](DECISIONS/)
- [Threat model](THREAT-MODEL.md) and [security model](../SECURITY.md)
- [Security receipts](SECURITY-RECEIPTS.md)
- [Test matrix](TEST-MATRIX.md): what is unit-tested, integration-tested, browser-tested and live-verified, stated separately
- [Implementation audit](IMPLEMENTATION-AUDIT.md)
