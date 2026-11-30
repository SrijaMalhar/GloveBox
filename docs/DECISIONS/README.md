# Architecture decision records

Each record states the context, the options that were considered, the decision, and what it costs. Records are not edited after they are accepted; a change of mind gets a new record that supersedes the old one.

| | Decision | Status |
| --- | --- | --- |
| [001](001-split-planner-and-reader.md) | Split the agent: a Planner that never reads and a Reader that never acts | Accepted |
| [002](002-reader-on-device-planner-in-cloud.md) | Run the Reader on device and the Planner in the cloud | Accepted |
| [003](003-deterministic-policy-and-provenance.md) | Decide every action in plain code, from provenance labels, strictest wins | Accepted |
| [004](004-signed-tighten-only-policy-bundles.md) | Ship policy changes as signed, tighten-only bundles over Remote Config | Accepted |
| [005](005-prove-egress-by-hash.md) | Prove the Planner request is email-free by rebuilding and hashing it | Accepted |
| [006](006-replay-mode-by-default.md) | Run in replay mode by default, with deterministic stand-ins for every model | Accepted |
| [007](007-independent-oracle.md) | Judge results with an oracle that shares no code with the policy | Accepted |
| [008](008-strip-hidden-content-never-render-html.md) | Strip hidden content before any model, and never render email HTML | Accepted |

To add one, copy the shape of an existing record, give it the next number, and link it here in the same pull request as the change it explains.
