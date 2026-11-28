/**
 * The app uses hash routing, so in-page links cannot be "#section" anchors:
 * they would be read as routes. Sections are reached by scrolling instead.
 */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  // Move focus for keyboard and screen reader users without a second jump.
  el.focus?.({ preventScroll: true });
}
