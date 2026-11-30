## What this changes

<!-- One or two sentences: what changes for someone using Glovebox, or for someone reading the code. -->

## Why

<!-- The problem, the issue it closes (Closes #123), or the decision record it follows. -->

## How it was checked

- [ ] `npm run ci` passes (typecheck, boundaries, tests, build)
- [ ] New or changed behaviour has a test that fails without this change
- [ ] Screenshots attached, if the interface changed (desktop and phone)

## Security

- [ ] Nothing derived from email can reach the Planner request
- [ ] The Reader gains no tools and no new way to influence an action without the evidence check
- [ ] Nothing here makes a policy decision less strict; any new rule only asks or blocks
- [ ] If any box above cannot be ticked, a decision record in `docs/DECISIONS/` explains why

## Documentation

- [ ] README, ARCHITECTURE, TESTING or BENCHMARKS updated where affected
- [ ] CHANGELOG updated under `Unreleased`
