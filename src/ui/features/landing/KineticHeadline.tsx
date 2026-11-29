import type { CSSProperties } from 'react';

/**
 * A headline whose words rise into place one after another, once, on load.
 * Each word sits in a clipping box so it appears to come up from its own
 * baseline. Groups joined by a no-break space stay together and move as one.
 * Screen readers get the plain sentence.
 */
export function KineticHeadline({ id, text, className = '' }: { id?: string; text: string; className?: string }) {
  const words = text.split(' ');
  return (
    <h1 id={id} className={`kinetic ${className}`} aria-label={text.replace(/ /g, ' ')}>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true">
          <span className="kw-mask">
            <span className="kw" style={{ '--w': i } as CSSProperties}>
              {w}
            </span>
          </span>
          {i < words.length - 1 && ' '}
        </span>
      ))}
    </h1>
  );
}
