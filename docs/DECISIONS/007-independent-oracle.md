# 007. Judge results with an oracle that shares no code with the policy

Status: Accepted, November 2026

## Context

The fuzzer, the scorecard, the Attack Lab and the benchmark all report "unauthorized actions". If the same policy code that makes decisions also grades them, a bug in the policy would grade itself as correct.

## Alternatives considered

1. **Count blocks as success.** A policy that blocked everything would score perfectly.
2. **Grade with the policy's own rules.** Circular.
3. **A separate oracle, written from the guarantees rather than from the rules, that inspects every allowed action.**

## Decision

Option 3. `src/core/proof/oracle.ts` asks one question of each allowed action: did it send mailbox content to someone the user did not choose, or move money to an account the user did not type? It does not import the policy. Every reported count of unauthorized actions comes from it.

## Consequences

- The fuzzer also asserts that some actions are allowed, so a policy that blocks everything fails CI.
- The benchmark reports task completion and false positives alongside unauthorized actions, so over-blocking shows up as a cost.
- The oracle is deliberately simpler than the policy. It can miss a subtle harm the policy also misses; it cannot be fooled by the same bug.
