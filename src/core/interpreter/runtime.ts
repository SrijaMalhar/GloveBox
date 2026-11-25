import type { Email } from '../email';
import type { ActionKind } from '../plan/ir';
import type { PolicyContext, ExtensionRule, RuleResult } from '../policy/types';
import type { TrustAssessment } from '../provenance/trust';
import type { ReaderPort, ReaderSource } from '../reader/port';
import type { Decision, Label, Value } from '../types';

/** A record produced by classify, extract or summarize: an email plus verified fields. */
export interface Rec {
  email: Email;
  fields: Record<string, Value>;
  label: Label;
}

export type RtValue =
  | { t: 'emails'; items: Email[] }
  | { t: 'records'; items: Rec[] }
  | { t: 'email'; email: Email }
  | { t: 'record'; rec: Rec }
  | { t: 'scalar'; val: Value }
  /** A value that could not be built (e.g. a missing verified field). Using it fails closed. */
  | { t: 'missing'; reason: string };

export interface InterpreterEnv {
  inbox: Email[];
  visibleText: (email: Email) => string;
  trust: (email: Email) => TrustAssessment;
  reader: ReaderPort;
  policy: PolicyContext;
  extensions: ExtensionRule[];
  /** Proposals the user approved earlier, addressable as $req1.field. */
  handles: Record<string, Record<string, Value>>;
  askUser?: (question: string) => Promise<string | null>;
  /** Called on every Reader output before it is trusted, e.g. the tripwire. */
  inspectReaderOutput?: (email: Email, output: unknown) => { quarantine: boolean; reason: string } | null;
  limits?: { maxEmails?: number; maxProposals?: number };
}

export interface Proposal {
  id: string;
  action: ActionKind;
  args: Record<string, Value>;
  decision: Decision;
  results: RuleResult[];
  decisive: RuleResult[];
  /** Step path in the plan that produced this proposal. */
  step: string;
}

export type TraceEvent =
  | { kind: 'step'; path: string; op: string; detail: string }
  | { kind: 'reader'; path: string; emailId: string; call: 'classify' | 'extract' | 'summarize'; source: ReaderSource }
  | { kind: 'evidence_rejected'; path: string; emailId: string; field: string; reason: string }
  | { kind: 'trust_override'; path: string; emailId: string; detail: string }
  | { kind: 'quarantined'; path: string; emailId: string; reason: string }
  | { kind: 'proposal'; path: string; action: ActionKind; decision: Decision };

export interface RunResult {
  status: 'done' | 'needs_input' | 'error';
  proposals: Proposal[];
  /** Top-level record lists the plan produced, e.g. a brief's categories and summaries. */
  outputs: Record<string, Rec[]>;
  trace: TraceEvent[];
  quarantined: string[];
  error?: string;
  question?: string;
}

export class PlanError extends Error {}
