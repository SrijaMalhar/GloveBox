import type { Capability } from '../../../app/capabilities';

const LAMP = { good: 'lamp-green', warn: 'lamp-amber', bad: 'lamp-red', neutral: '' } as const;
const STATE: Record<Capability['state'], string> = {
  ready: 'Ready',
  'download required': 'Download required',
  downloading: 'Downloading',
  unavailable: 'Unavailable',
  connected: 'Connected',
  'not configured': 'Not configured',
  verified: 'Verified',
  unverified: 'Not verified',
  failed: 'Failed',
  active: 'Active',
  off: 'Off',
};

/** Capabilities with their real state; a green lamp only for what has been seen working. */
export function CapabilityList({ caps, compact = false }: { caps: Capability[]; compact?: boolean }) {
  return (
    <ul className={`caps ${compact ? 'caps-compact' : ''}`}>
      {caps.map((c) => (
        <li key={c.id} className={`cap cap-${c.tone}`}>
          <span className={`lamp ${LAMP[c.tone]}`} aria-hidden="true" />
          <span className="cap-name">{c.name}</span>
          <span className="cap-state">{STATE[c.state]}</span>
          {!compact && <span className="cap-detail">{c.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
