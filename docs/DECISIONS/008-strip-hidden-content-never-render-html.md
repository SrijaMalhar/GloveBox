# 008. Strip hidden content before any model, and never render email HTML

Status: Accepted, November 2026

## Context

The most common email injection hides an instruction where a person cannot see it: `display:none`, a 1px white font, text the colour of its background, or invisible Unicode tag characters. A model given the raw HTML or the DOM's `textContent` reads all of it.

## Alternatives considered

1. **Give the model the raw HTML.** What the baseline does; it reads every hidden instruction.
2. **Give the model `textContent`.** Drops tags, keeps hidden text.
3. **Compute what a person would actually see, give the model only that, and show the user what was removed and where.**

## Decision

Option 3. The X-ray walks the parsed HTML and removes text hidden by CSS (display, visibility, opacity, font size under 3px, WCAG contrast under 1.5 against the computed background, off-screen positioning, zero-size boxes) and strips Unicode tag, zero-width and bidirectional characters. The UI never renders email HTML as HTML; boundary rule B8 fails the build on `dangerouslySetInnerHTML` or `innerHTML =`. The UV lamp shows the removed text in place.

## Consequences

- Hidden instructions never reach the Reader, and the user sees exactly what was hidden and how.
- The X-ray is defence in depth, not a guarantee: a visible instruction still reaches the Reader, and the guarantees in [003](003-deterministic-policy-and-provenance.md) are what stop it from acting.
- A legitimate email that hides text (newsletter preheaders, for example) loses that text. It was not meant to be read, so nothing a person sees is lost.
