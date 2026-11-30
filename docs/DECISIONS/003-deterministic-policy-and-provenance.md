# 003. Decide every action in plain code, from provenance labels, strictest wins

Status: Accepted, November 2026

## Context

A plan produces proposed actions: send, forward, create an event, prepare a payment. Something has to decide which may run. If that decision is made by a model, it inherits the same weakness the split was meant to remove.

## Alternatives considered

1. **Ask a model whether the action is safe.** Flexible, but a model judging attacker-written text can be argued with.
2. **Allow-list actions by type.** Easy to reason about, but "forward an email" is safe to a colleague and harmful to an attacker; the type alone does not say which.
3. **Label every value with where it came from and decide from the labels in code.** The decision depends on the sender's trust tier, the source thread, who typed the recipient, and the vendor's payment history.

## Decision

Option 3. The interpreter labels every value with its trust tier, source emails, senders, evidence spans and origin. Joining values keeps the weakest tier. Four core rules are compiled in:

- I1, recipient integrity: mailbox content goes only to addresses the user typed, verified contacts, or participants of the source thread.
- I2, money, credentials and codes: payments are never automatic; changed or untrusted bank details are blocked; codes go only to addresses the user typed.
- I3, Planner isolation: the Planner chooses the shape of the work, never the data.
- I4, fail closed: anything missing or unknown blocks that action, not the whole plan.

Decisions combine as a lattice, `allow < ask < block`, and the strictest result wins.

## Consequences

- Every decision comes with a rule id and a reason, which the decision cards, the Permissions page and the security log show.
- No rule can loosen another, so signed extensions ([004](004-signed-tighten-only-policy-bundles.md)) can only add `ask` or `block`.
- The policy is pure, with no I/O, so the Permissions page computes its whole table by calling the same `evaluate()` on real inbox emails.
- Rules can be stricter than a user would like. With the shipped bundle, rule P1 stops a verified contact on Gmail from receiving company invoices; the benchmark reports this as its one false positive rather than hiding it.
