# 005. Prove the Planner request is email-free by rebuilding and hashing it

Status: Accepted, November 2026

## Context

Guarantee G1 says no byte derived from email reaches the Planner. A guarantee that is only asserted in a code comment cannot be checked by a user, a judge or a test.

## Alternatives considered

1. **Code review.** Necessary, not sufficient, and invisible at runtime.
2. **Scan the outgoing request for strings that appear in the inbox.** Misses paraphrase and encoded content, and false-alarms on common words.
3. **Make tainted strings a different type, then prove it at runtime by rebuilding the request with an empty inbox and comparing SHA-256 digests.**

## Decision

Option 3. Strings derived from email carry a TypeScript brand, and `buildPlannerRequest` only accepts `S & RejectTainted<S>`, so passing one is a compile error. `assertEgressAllowed` repeats the check at runtime. Every request is canonicalised and hashed, then rebuilt with no inbox; if the two digests differ, the request is not sent. Boundary rule B6 stops the Planner path importing email, the scanner or the Reader.

## Consequences

- The frame shows "Email that crossed: 0 B" and the last request's hash for every run, and Proof Mode E2 swaps the inbox for an attack-only inbox to show the hash does not move.
- The Attack Lab shows both digests for each attack email.
- The Planner can only work from names (handles, field names), never values. That limits what a plan can express; see [001](001-split-planner-and-reader.md).
