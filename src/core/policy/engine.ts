import { evaluateCore } from './core';
import { evaluateExtensions } from './extensions';
import { strictest } from './lattice';
import type { ExtensionRule, PolicyInput, PolicyOutcome } from './types';

/**
 * Final decision = strictest(core rules, extension rules).
 * Because the join can only move up the lattice, no extension can produce a
 * weaker decision than the core alone would.
 */
export function evaluate(input: PolicyInput, extensions: ExtensionRule[] = []): PolicyOutcome {
  const results = [...evaluateCore(input.action, input.args, input.ctx), ...evaluateExtensions(extensions, input)];
  const decision = strictest(...results.map((r) => r.decision));
  return { decision, results, decisive: results.filter((r) => r.decision === decision) };
}
