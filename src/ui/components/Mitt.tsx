export type MittMood = 'happy' | 'alert' | 'guarding';

/**
 * Mitt, the Glovebox mascot: a small glovebox with a visor and two padded
 * mitts. Mitt handles what is inside without ever touching it.
 */
export function Mitt({ size = 40, mood = 'happy', title = 'Mitt' }: { size?: number; mood?: MittMood; title?: string }) {
  const eye = mood === 'alert' ? '#FFB4A8' : '#7FE3FF';
  return (
    <svg width={size * 1.2} height={size} viewBox="-12 0 144 120" role="img" aria-label={title} className={`mitt mitt-${mood}`}>
      <line x1="60" y1="21" x2="60" y2="9" stroke="#24489F" strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="8" r="5" fill={mood === 'alert' ? '#F04438' : '#F5B841'} className="mitt-beacon" />
      <rect x="31" y="18" width="58" height="15" rx="7.5" fill="#24489F" />
      <rect x="22" y="28" width="76" height="66" rx="18" fill="#2F5BD3" stroke="#1E3F95" strokeWidth="2" />
      <rect x="32" y="40" width="56" height="30" rx="13" fill="#0F1B3D" />
      {mood === 'guarding' ? (
        <>
          <rect x="41" y="53" width="14" height="4" rx="2" fill={eye} />
          <rect x="65" y="53" width="14" height="4" rx="2" fill={eye} />
        </>
      ) : (
        <>
          <ellipse cx="48" cy="55" rx="6" ry="7" fill={eye} />
          <ellipse cx="72" cy="55" rx="6" ry="7" fill={eye} />
          <circle cx="50" cy="52" r="2" fill="#fff" />
          <circle cx="74" cy="52" r="2" fill="#fff" />
        </>
      )}
      {mood === 'alert' ? (
        <path d="M52 84 Q60 79 68 84" fill="none" stroke="#E6ECFB" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path d="M51 80 Q60 87 69 80" fill="none" stroke="#E6ECFB" strokeWidth="3" strokeLinecap="round" />
      )}
      <circle cx="22" cy="66" r="7" fill="#1E3F95" />
      <circle cx="98" cy="66" r="7" fill="#1E3F95" />
      <line x1="19" y1="63" x2="11" y2="50" stroke="#1E3F95" strokeWidth="6" strokeLinecap="round" />
      <line x1="101" y1="66" x2="106" y2="69" stroke="#1E3F95" strokeWidth="6" strokeLinecap="round" />
      <g transform="rotate(-18 14 50)" className="mitt-wave">
        <rect x="4" y="44" width="18" height="10" rx="4" fill="#E09A1A" />
        <path d="M3 44 C1 30 7 22 14 22 C21 22 25 30 23 44 Z" fill="#F5B841" />
        <path d="M2 36 C-3 34 -3 27 2 26 C5 26 6 30 6 33" fill="#F5B841" />
      </g>
      <rect x="98" y="62" width="10" height="16" rx="4" fill="#E09A1A" />
      <path d="M104 64 C118 62 120 74 116 82 C112 90 102 90 100 82 Z" fill="#F5B841" />
      <path d="M112 66 C118 60 124 64 120 70" fill="#F5B841" />
      <rect x="36" y="92" width="16" height="8" rx="4" fill="#24489F" />
      <rect x="68" y="92" width="16" height="8" rx="4" fill="#24489F" />
    </svg>
  );
}
