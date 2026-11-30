# 006. Run in replay mode by default, with deterministic stand-ins for every model

Status: Accepted, November 2026

## Context

The public demo has to work for anyone who opens it, on any browser, without a Firebase project or Gemini Nano. Tests and benchmarks have to give the same numbers on every run.

## Alternatives considered

1. **Require live models.** Most faithful, but the demo breaks without credentials, results vary run to run, and CI would need secrets.
2. **Mock the models only in tests.** Reproducible tests, but the public demo would still need live models.
3. **A replay mode that swaps only the model calls for deterministic stand-ins, while every security mechanism runs the same code.**

## Decision

Option 3. With no Firebase configuration, the app runs in replay mode: recorded Reader outputs for the demo inbox, a rule-based Reader for any other email, built-in plans for the Planner, and a scripted baseline. The mode is labelled in the frame. Provenance, scanning, evidence checks, the interpreter, the policy, Proof Mode, the Attack Lab and the benchmark are the same code in both modes.

## Consequences

- CI needs no secrets, and the benchmark, fuzzer and Attack Lab results are reproducible from a seed.
- Replay mode cannot show how a real model behaves against a new attack. The Arena and live mode exist for that, and the Attack Lab has a "Reader is completely fooled" switch that assumes the worst instead.
- The recorded outputs have to be kept in step with the demo inbox; `tests/fixtures.test.ts` checks that they are.
