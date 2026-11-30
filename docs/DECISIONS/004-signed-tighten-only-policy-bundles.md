# 004. Ship policy changes as signed, tighten-only bundles over Remote Config

Status: Accepted, November 2026

## Context

Organisations need to add rules without a release, for example "invoices never go to free-mail". Firebase Remote Config can deliver values to open clients in real time. But whoever controls the config channel would then control the policy.

## Alternatives considered

1. **Read rules from Remote Config as-is.** Fast to change, and a compromised console becomes a policy bypass.
2. **Compile every rule into the app.** Safe, but every change needs a release.
3. **Treat Remote Config as delivery only: accept a bundle only if it is signed by a pinned key, is not older than the last one, and can only make decisions stricter.**

## Decision

Option 3. Bundles are Ed25519-signed (`@noble/ed25519`) against a public key pinned in `src/config/policyKeys.ts`. A bundle is rejected if the signature fails, the key is unknown, the version rolls back, the JSON is malformed, or any rule says `allow`. The last accepted bundle is stored and re-verified at every start. `onConfigUpdate` applies a new bundle without a reload.

## Consequences

- A compromised config channel can at worst withhold an update. Proof Mode E4 throws six hostile bundles at a fresh key pair and only the legitimate one is accepted.
- The demo ships with a signing key so it works out of the box. Real deployments must generate their own with `npm run policy:keygen` and keep the private half offline; this is stated in SECURITY.md.
- Rules can only be added, never relaxed, at runtime. Loosening a rule requires a release.
