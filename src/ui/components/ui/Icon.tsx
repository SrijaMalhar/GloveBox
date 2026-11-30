/**
 * Glovebox's own icon set: drawn on a 20px grid with a 1.5px stroke, square
 * caps and mitred corners, to match the square panels of the interface.
 */
const PATHS = {
  inbox: 'M3 4h14v12H3zM3 11h4.5l1 2h3l1-2H17',
  ask: 'M4 6l4 4-4 4M10 14h6',
  shield: 'M10 2.8l6.2 2.4v4.6c0 3.6-2.6 6.2-6.2 7.4-3.6-1.2-6.2-3.8-6.2-7.4V5.2zM7 10h6M7 12.8h6',
  requests: 'M3.5 5.5h13M3.5 10h7M3.5 14.5h5M12.5 13.5l2 2 3.5-4',
  proof: 'M8 3v5.2L3.8 16.2h12.4L12 8.2V3M6.8 3h6.4M5.6 12.8h8.8',
  scorecard: 'M3 16.5h14M5.5 16.5V7M9 16.5V10M12.5 16.5V4.5M16 16.5v-3',
  arena: 'M10 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 1 1 0-11zM10 1.8v4M10 14.2v4M1.8 10h4M14.2 10h4',
  status: 'M2 10.5h3.8l2-5 4.4 9.5 2-4.5H18',
  judge: 'M3 5.5h14M10 2.5v3M5.5 5.5l-2.5 6a2.5 2.5 0 0 0 5 0zM14.5 5.5l-2.5 6a2.5 2.5 0 0 0 5 0zM7 17.5h6M10 5.5v12',
  lab: 'M7.5 2.5h5M8.5 2.5v5L3.6 15.4a1.3 1.3 0 0 0 1.1 2h10.6a1.3 1.3 0 0 0 1.1-2L11.5 7.5v-5M5.6 12.5h8.8',
  log: 'M4 4.5h12M4 8.5h12M4 12.5h8M4 16.5h5M14.5 13.5l1.5 1.5 3-3',
  architecture: 'M3 3.5h6v4H3zM11 3.5h6v4h-6zM7 12.5h6v4H7zM6 7.5v2.5h8V7.5M10 10v2.5',
  permissions: 'M10 2.5l6 2.5v4.5c0 4-2.7 6.8-6 8-3.3-1.2-6-4-6-8V5zM7.2 10l2 2 3.8-4',
  inspect: 'M2.5 4.5h11v8h-11zM2.5 4.5l5.5 4.5 5.5-4.5M14 11.5a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 1 1 0-5.2zM16 16.2l2 2',
  radar: 'M10 10m-7.5 0a7.5 7.5 0 1 0 15 0 7.5 7.5 0 1 0-15 0M10 10m-4 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M10 10L15.3 4.7M13.2 13.6h.01',
  search: 'M8.5 3.5a5 5 0 1 1 0 10 5 5 0 1 1 0-10zM12.2 12.2l4.3 4.3',
  more: 'M4 9h3v3H4zM8.5 9h3v3h-3zM13 9h3v3h-3z',
  close: 'M5 5l10 10M15 5L5 15',
  arrowUp: 'M10 16V4M5 9l5-5 5 5',
  back: 'M12.5 4.5L7 10l5.5 5.5',
  home: 'M3.5 9.5L10 4l6.5 5.5M5.5 8v8h9V8',
  external: 'M8.5 4H4v12h12v-4.5M11.5 3.5h5v5M16.5 3.5L9 11',
  keyboard: 'M2.5 5.5h15v9h-15zM5.5 8.5h1M8.5 8.5h1M11.5 8.5h1M14.5 8.5h0M6.5 11.5h7',
  enter: 'M16 4v6H5M8 7l-3 3 3 3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
