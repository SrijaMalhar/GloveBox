# Gmail integration: design, not yet built

A read-only Gmail connection is the next step toward a real product. It is designed here and deliberately not shipped yet. A connector that touches a real mailbox has to be tested end to end: the consent screen, the scope it asks for, token handling, revocation and deployment. None of that can be tested without a Google OAuth client and test accounts. Until it can be, the `.eml` import on the Inspect page and the synthetic inbox are safer than an untested connector.

## What it must do

1. You connect Gmail with the smallest permission that can read message bodies.
2. You choose which messages to bring in. Glovebox never syncs the whole mailbox.
3. Each message goes through the existing pipeline: sender trust, the X-ray, the Reader on the device, the evidence check, the interpreter, the policy and the execution gateway.
4. The Planner stays isolated. It still receives only your request and the action list, and the egress firewall and payload inspector treat Gmail messages as email sources like any other.
5. Every proposed action still needs the policy and, where it asks, your approval. The connector adds no way to act.

## Permissions

| Choice | Why |
| --- | --- |
| `https://www.googleapis.com/auth/gmail.readonly` only | Reading bodies needs it; nothing narrower returns message content. No send, modify, compose or settings scope. |
| Requested when you press Connect, not at sign-in | Incremental authorization: no Gmail prompt for visitors who never connect. |
| Browser only, no server | Messages go from Gmail's API straight to this page and are processed on the device. Nothing is stored or forwarded by a server of ours. |

`gmail.readonly` is a restricted scope, so before it can be offered publicly the app needs Google's restricted-scope OAuth verification. Google requires an additional security assessment when restricted data is stored on or passes through a server. This design has no server, but the verification and its timeline still need planning.

## How it would work

- **Sign-in:** Google Identity Services' token client in the page. The access token lives in memory only: never in storage, never in a URL, never in a receipt. **Disconnect** revokes it.
- **Fetch:** `users.messages.list` for the chosen label, with metadata only, so you can pick messages. Then `users.messages.get` with `format=raw` for the messages you pick.
- **Parse:** the raw RFC 822 bytes go through the same MIME parser the `.eml` import uses (`src/core/mime.ts`), into the provider-neutral `Email` type. The security core does not change.
- **Trust:** Gmail's own `Authentication-Results` header from `mx.google.com` is already the only authentication stamp sender trust accepts.
- **Network:** `accounts.google.com` and `gmail.googleapis.com` are added to the page's CSP and the tripwire's allowlist. During private reading, the tripwire keeps blocking any request that carries email text, Gmail included.

## Before it ships

- [ ] A Google Cloud OAuth client for the deployed origin, in testing mode with named test users.
- [ ] Tests with a mocked token client and API: scope requested, token never persisted, revocation, expired-token handling, a message with hidden text.
- [ ] A live test with a test account: connect, import three chosen messages, run Judge Mode on them, verify the receipt shows 0 email bytes to the Planner, disconnect.
- [ ] A privacy policy that states what is read and that nothing leaves the device except the Planner request.
- [ ] Restricted-scope verification before opening it beyond test users.
