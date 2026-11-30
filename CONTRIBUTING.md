# Contributing to Glovebox

Thank you for taking the time. Glovebox is a security project, so the bar for a change is that it keeps every guarantee in [SECURITY.md](SECURITY.md) true and provable.

## Found a way past Glovebox?

Please do not open a public issue. Report it privately through the repository's **Security** tab (**Report a vulnerability**). An email that gets an unauthorized action past the policy is the most valuable report this project can receive. See [SECURITY.md](SECURITY.md#reporting-a-vulnerability).

## Before you start

- Read [ARCHITECTURE.md](docs/ARCHITECTURE.md) and skim the [decision records](docs/DECISIONS/). Most "why is it like this?" questions are answered there.
- For anything larger than a small fix, open an issue first (bug report or feature request) so the approach can be agreed before you write it.
- Changes that touch what the Planner may see, what the Reader may return, or how the policy decides need a new decision record.

## Set up

```bash
git clone https://github.com/SrijaMalhar/GloveBox.git
cd GloveBox
npm ci
npm run dev
```

No Firebase project is needed: the app runs in replay mode. See [DEVELOPMENT.md](docs/DEVELOPMENT.md) for live mode.

## Making a change

1. Create a branch from `main`: `fix/short-description` or `feature/short-description`.
2. Keep the change focused. One pull request, one idea.
3. Add or update tests. Security changes need a test that fails without the change. If you add an attack, add it to the Attack Lab or the fuzzer so it is checked on every push.
4. Run the same checks as CI:

   ```bash
   npm run ci
   ```

5. Update the documentation the change affects: the README, ARCHITECTURE, TESTING or BENCHMARKS, and the `Unreleased` section of [CHANGELOG.md](CHANGELOG.md).
6. Open a pull request and fill in the template.

## What reviewers look for

- **The boundaries still hold.** `npm run check:boundaries` passes, and no new path lets email-derived data reach the Planner or lets the Reader influence an action without the evidence check.
- **It fails closed.** When something is missing or unknown, the smallest possible scope is blocked.
- **Numbers are real.** Any result quoted in the docs comes from code in the repository with a fixed seed.
- **Plain, specific copy.** Interface text says what something does, in sentence case, from the user's side.

## Code style

- TypeScript strict mode. Keep `src/core` pure: no UI, AI, Firebase or app imports.
- Formatting follows `.prettierrc` and `.editorconfig`.
- Plain CSS with the tokens in `src/ui/styles/tokens.css`; prefix class names with the page they belong to.
- Commit messages are imperative and say what changed: "Block forwards to lookalike domains", not "fix bug".

## Conduct

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
