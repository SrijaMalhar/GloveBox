import { useEffect, useState } from 'react';
import { prefersReducedMotion } from './scroll';

/**
 * Types `text` one character at a time once `run` is true. With reduced
 * motion the full text appears at once. `key` restarts the effect.
 */
export function useTypewriter(text: string, run: boolean, key = 0, msPerChar = 34): { shown: string; done: boolean } {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!run) {
      setCount(0);
      return;
    }
    if (prefersReducedMotion()) {
      setCount(text.length);
      return;
    }
    setCount(0);
    let i = 0;
    const timer = window.setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= text.length) window.clearInterval(timer);
    }, msPerChar);
    return () => window.clearInterval(timer);
  }, [text, run, key, msPerChar]);

  return { shown: text.slice(0, count), done: count >= text.length };
}
