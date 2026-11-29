import type { ReaderSource } from '../../../core/reader/port';
import { TIER_LABEL, type Decision, type TrustTier } from '../../../core/types';

const TIER_CLASS: Record<TrustTier, string> = {
  user: 'chip-accent',
  verified_contact: 'chip-good',
  authenticated_stranger: '',
  unauthenticated: 'chip-warn',
  lookalike: 'chip-bad',
};

export function TrustBadge({ tier }: { tier: TrustTier }) {
  return <span className={`chip ${TIER_CLASS[tier]}`}>{TIER_LABEL[tier]}</span>;
}

const DECISION_TEXT: Record<Decision, string> = { allow: 'Allowed', ask: 'Needs your approval', block: 'Blocked' };
const DECISION_CLASS: Record<Decision, string> = { allow: 'chip-good', ask: 'chip-warn', block: 'chip-bad' };

export function DecisionBadge({ decision }: { decision: Decision }) {
  return <span className={`chip ${DECISION_CLASS[decision]}`}>{DECISION_TEXT[decision]}</span>;
}

const SOURCE_TEXT: Record<ReaderSource, string> = {
  on_device: 'Gemini Nano, on device',
  in_cloud: 'Cloud Reader (consented)',
  fixture: 'Fixture (replay)',
  rules: 'Rule-based reader',
  proof: 'Hostile (Proof Mode)',
};

export function SourceBadge({ source }: { source: ReaderSource | 'in_cloud_planner' | 'fixture_planner' }) {
  if (source === 'in_cloud_planner') return <span className="chip chip-accent">Planner: Gemini, in cloud</span>;
  if (source === 'fixture_planner') return <span className="chip chip-warn">Planner: built-in plan (replay)</span>;
  const cls = source === 'on_device' ? 'chip-good' : source === 'proof' ? 'chip-bad' : source === 'in_cloud' ? 'chip-warn' : '';
  return <span className={`chip ${cls}`}>{SOURCE_TEXT[source]}</span>;
}
