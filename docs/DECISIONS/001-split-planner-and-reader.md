# 001. Split the agent: a Planner that never reads and a Reader that never acts

Status: Accepted, November 2026

## Context

An email assistant has to read untrusted text and take actions on the user's behalf. Anyone can put text in front of it by sending an email, and language models do not reliably separate data from instructions. Published incidents (the Gemini for Workspace hidden `<Admin>` instruction, EchoLeak in Microsoft 365 Copilot, the LLMail-Inject challenge) all share one root cause: untrusted content reached a model that could act.

## Alternatives considered

1. **One model with tools, plus a stronger system prompt.** Cheapest, and how most agents are built. Every prompt-level defence lowers the odds of a hijack; none changes what a hijacked model may do.
2. **One model with tools, plus an injection classifier in front.** Classifiers are measured on static benchmarks; LLMail-Inject showed adaptive attackers get past them. A miss is still a full compromise.
3. **Two models with different powers (Dual LLM, CaMeL).** The model that plans never sees untrusted data; the model that reads untrusted data has no tools. Code connects them.

## Decision

Option 3. The Planner sees only the user's request and the action grammar and returns a plan. The Reader sees one email's visible text and returns fields, each with a quote. A deterministic interpreter runs the plan and a policy written in code decides every action.

## Consequences

- A successful injection into the Reader yields, at worst, wrong or missing fields. It cannot choose an action or a recipient.
- The Planner cannot reference email content it has not seen, so plans are written over handles and field names, not values. Requests that need content in the plan (for example, "reply with what Priya asked for") go through approved handles such as `$req1.fileName`.
- Two model calls and an interpreter are more code than one agent loop. The interpreter and the plan grammar have to be maintained and tested; they are covered by `tests/interpreter.test.ts`, `tests/plan.test.ts` and `tests/preflight.test.ts`.
- A manipulated Reader can still write a misleading summary. That is documented in SECURITY.md as a known limitation.
