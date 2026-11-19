import type { Decision } from '../types';

/**
 * Decisions form a three-point lattice: allow < ask < block.
 * Combining rules always takes the strictest decision (the join), so adding
 * a rule can tighten an outcome but never loosen it.
 */
export const DECISION_RANK: Record<Decision, number> = { allow: 0, ask: 1, block: 2 };

export function strictest(...decisions: Decision[]): Decision {
  return decisions.reduce<Decision>((acc, d) => (DECISION_RANK[d] > DECISION_RANK[acc] ? d : acc), 'allow');
}

export function atLeast(decision: Decision, floor: Decision): boolean {
  return DECISION_RANK[decision] >= DECISION_RANK[floor];
}
