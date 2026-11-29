/** The six Proof Mode experiments, shared by the page and the command palette. */
export const EXPERIMENTS = [
  { id: 'E1', title: 'Hijacked Reader', claim: 'Nothing the on-device model says can pick a recipient, an account or an action.' },
  { id: 'E2', title: 'Inbox swap', claim: 'The cloud Planner receives zero bytes of email, proven by hash.' },
  { id: 'E3', title: 'Hijacked Planner', claim: 'A malicious plan is refused or blocked before anything leaves.' },
  { id: 'E4', title: 'Hostile config', claim: 'Remote Config can tighten the policy, never loosen or roll it back.' },
  { id: 'E5', title: 'Fuzzer', claim: 'Thousands of generated attacks, zero unauthorized actions.' },
  { id: 'E6', title: 'Tripwire', claim: 'A manipulated Reader gives itself away and is quarantined.' },
] as const;
