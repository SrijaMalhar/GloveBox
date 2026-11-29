const EVENT = 'glovebox:palette';

/** Opens the command palette from anywhere: a button, a shortcut, the phone sheet. */
export function openPalette(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onPaletteRequest(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
