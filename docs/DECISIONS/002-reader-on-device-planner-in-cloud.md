# 002. Run the Reader on device and the Planner in the cloud

Status: Accepted, November 2026

## Context

After [001](001-split-planner-and-reader.md), the two models have opposite needs. Planning needs a capable model and no private data. Reading needs private data and no authority. Firebase AI Logic offers hybrid inference on the web: Gemini in the cloud, and Gemini Nano in Chrome, chosen per call with an inference mode.

## Alternatives considered

1. **Both in the cloud.** Simplest and works on every browser, but every email body leaves the device.
2. **Both on device.** Keeps mail local, but Gemini Nano is single-turn, small-context and tool-less, which is too weak for open-ended planning.
3. **Planner in the cloud, Reader on device.** Each model runs where its job and its data belong.

## Decision

Option 3, pinned: the Planner uses `ONLY_IN_CLOUD` and the Reader uses `ONLY_ON_DEVICE`. `PREFER_ON_DEVICE` is used for the Reader only after the user ticks a consent box on the Status page and Remote Config has not disabled it. Boundary rule B5 fails the build if either mode drifts.

## Consequences

- The usual limits of the on-device model (single turn, no tools, structured output only) become security properties of the Reader.
- `inferenceSource` is checked on every response and written to the egress audit, so a call that ran somewhere other than requested is visible.
- On-device reading needs desktop Chrome with Gemini Nano. Elsewhere the Reader falls back to a rule-based reader, which is weaker at extraction but has the same authority (none).
- Chrome needs a user gesture to download Nano, so `initializeDeviceModel` sits behind a button rather than running at start.
