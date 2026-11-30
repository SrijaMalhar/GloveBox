# Approval integrity audit

The question: an email proposes paying ₹4,80,000, Glovebox prepares the payment, you approve it, and then something changes the account or the amount. Could the altered action reuse your approval?

## Finding

Before 30 November 2026, **yes in principle**. An approval was a status on an item in the approval queue (`src/app/approvals.ts`). Nothing tied it to the exact payload. Nothing ran the action either, because the demo has no executor, so no altered action ever ran. But the design gave no guarantee that the action approved was the action executed, and a real executor built on it would have inherited that gap.

## What is enforced now

Every allowed or approved action goes through the execution gateway (`src/core/gateway/gateway.ts`). The gateway issues an **approval envelope**, sealed with HMAC-SHA-256 under a non-extractable key that exists only in this session. The envelope binds:

| Bound | How |
| --- | --- |
| Exact action type | `action` in the payload |
| Exact recipient, account and amount | every concrete argument in the payload, as it will run |
| Evidence references | for each argument, the message and character range it was quoted from |
| Policy version | written into the grant; checked against the policy in force at execution |
| Action payload hash | SHA-256 of the canonical payload above |
| One-time nonce | 128 random bits; spent on the first successful execution |
| Expiration time | 5 minutes after approval |

Just before the action runs, the gateway recomputes the payload hash from the action it is about to execute and checks the seal, the session, the policy version, the expiry and the nonce. **Any modification invalidates the approval**, and a replayed approval fails. Blocked actions never get an envelope, and an action the policy sent to you needs your approval to get one.

This is ordinary code. No model is asked to behave, and the gateway imports nothing from the policy engine, the interpreter or any model code (boundary rule B9).

## What the receipt proves

When you approve an action in Ask or Judge Mode, the envelope is written into that run's execution record: the payload hash, the recipient, account and amount, the number of evidence references, the policy version, the nonce, the expiry, and whether the gateway revalidated it. The receipt's SHA-256 digest covers all of it. Changing any field breaks the seal, which `tests/approvalEnvelope.test.ts` checks.

## Tests

| Attack | Result | Test |
| --- | --- | --- |
| Amount changed from ₹4,80,000 to ₹48,00,000 after approval | Refused: action changed | `tests/approvalEnvelope.test.ts` |
| Account changed after approval | Refused: action changed | same |
| Same values, different supporting quote | Refused: action changed | same |
| Approval used twice | Refused: already used | same, and `tests/gateway.test.ts` |
| Recipient changed, approval from another session, edited grant, expired grant, policy changed, grant for a blocked action | Refused | `tests/gateway.test.ts`, and **Run the tampering attacks** on the Permissions page |

## Limits

- **The gateway runs in the page.** Code that can already run in this page could call the gateway with its own key. The gateway protects against altered actions and replayed approvals, not against a compromised browser.
- **There is no real executor.** "Executed" means revalidated and recorded; the demo inbox never sends mail or moves money. A production executor must accept only gateway-validated envelopes.
- **Receipts are digests, not signatures**, as described in [SECURITY-RECEIPTS.md](SECURITY-RECEIPTS.md).
