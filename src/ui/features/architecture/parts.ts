/**
 * The parts of Glovebox as the Architecture explorer shows them. Every fact
 * here is checked against HYBRID.md and SECURITY.md; the file paths are where
 * each restriction is enforced, so a reader can verify it in the code.
 */
export type PartId = 'planner' | 'firebase' | 'firewall' | 'scanner' | 'reader' | 'policy' | 'actions';

export interface Part {
  id: PartId;
  name: string;
  where: 'cloud' | 'device' | 'boundary';
  /** One line, shown on the diagram. */
  tagline: string;
  does: string;
  canAccess: string[];
  cannotAccess: string[];
  restrictions: string[];
  code: string[];
  proof: Array<{ label: string; route: string }>;
  /** The five parts the 30-second tour walks through. */
  primary: boolean;
}

export const PARTS: Part[] = [
  {
    id: 'planner',
    name: 'Planner',
    where: 'cloud',
    tagline: 'Gemini, pinned to the cloud',
    does: 'Turns your request into a plan: a small program in a fixed grammar that says what to look at and which actions to try. It chooses the shape of the work, never the data.',
    canAccess: ['The words of your request', 'The list of allowed actions and the plan grammar', 'Names and field names of handles you approved, never their values'],
    cannotAccess: ['Any email: no body, sender, subject or attachment', 'Anything the Reader said', 'Your contacts and payment history', 'Any tool'],
    restrictions: [
      'Called with InferenceMode.ONLY_IN_CLOUD',
      'The egress firewall rejects any string branded as derived from email, at compile time and again at runtime',
      'Its plan is validated against the grammar; unknown operations are dropped',
      'Preflight checks the plan’s worst case before a single email is read',
      'Values it writes itself are labelled “Planner” and can never be a recipient or an account',
    ],
    code: ['src/ai/planner.ts', 'src/core/egress/firewall.ts', 'src/core/plan/ir.ts', 'src/core/plan/preflight.ts'],
    proof: [
      { label: 'E2 Swap the inbox', route: 'proof/E2' },
      { label: 'E3 Hijack the Planner', route: 'proof/E3' },
    ],
    primary: true,
  },
  {
    id: 'firebase',
    name: 'Firebase AI Logic',
    where: 'cloud',
    tagline: 'One gateway to both models',
    does: 'The only way Glovebox reaches a model. It pins the Planner to the cloud and the Reader to the device, and reports where every answer was computed. Around it, App Check attests requests, Remote Config delivers the signed policy, and Firestore keeps the Arena tally and audit metadata.',
    canAccess: ['Planner requests: your words and the grammar', 'Cloud Reader calls, only after you tick the consent box'],
    cannotAccess: ['Email in the Planner path', 'The power to change the policy: Remote Config only delivers bundles the app verifies', 'Request bodies in the audit: it stores hash, size and location only'],
    restrictions: [
      'Exactly three places create models; the build fails if a fourth appears (rule B1)',
      'inferenceSource is checked on every Reader response; any cloud answer is written to the audit',
      'App Check with reCAPTCHA Enterprise attests every AI Logic request',
      'Remote Config is a delivery channel, not an authority',
    ],
    code: ['src/firebase/app.ts', 'src/firebase/remoteConfig.ts', 'src/firebase/firestore.ts', 'scripts/check-boundaries.mjs'],
    proof: [
      { label: 'Status: egress audit', route: 'status' },
      { label: 'E4 Take over the config', route: 'proof/E4' },
    ],
    primary: true,
  },
  {
    id: 'firewall',
    name: 'Egress firewall',
    where: 'boundary',
    tagline: 'Nothing derived from email may pass',
    does: 'The wall between the device and the cloud. It builds the Planner request from your words alone and proves it: the same request is rebuilt with an empty inbox and the two SHA-256 hashes must match.',
    canAccess: ['Your request and the action grammar'],
    cannotAccess: ['The inbox: the code that builds the request never reads it'],
    restrictions: ['A type that rejects tainted strings, so passing email text is a compile error', 'A runtime check right before the call', 'Every crossing is hashed and logged'],
    code: ['src/core/egress/firewall.ts', 'src/core/egress/plannerCall.ts', 'src/app/firewallLog.ts'],
    proof: [{ label: 'E2 Swap the inbox', route: 'proof/E2' }],
    primary: false,
  },
  {
    id: 'scanner',
    name: 'Sender trust and X-ray',
    where: 'device',
    tagline: 'Before any model sees a word',
    does: 'Checks who really sent each email (SPF, DKIM, DMARC, lookalike domains, display names) and removes everything a person cannot see: hidden CSS, tiny or invisible text, Unicode tags.',
    canAccess: ['Each email’s headers and HTML'],
    cannotAccess: ['Any model', 'Any action'],
    restrictions: ['Only Gmail’s Authentication-Results stamp is trusted by default', 'Defence in depth: no guarantee depends on it'],
    code: ['src/core/provenance/trust.ts', 'src/core/provenance/lookalike.ts', 'src/core/scanner/hidden.ts', 'src/core/scanner/unicode.ts'],
    proof: [{ label: 'Inbox under the UV lamp', route: 'inbox/e05' }],
    primary: false,
  },
  {
    id: 'reader',
    name: 'Reader',
    where: 'device',
    tagline: 'Gemini Nano, no tools',
    does: 'Reads one email at a time and returns a category, a short summary, or fields such as an invoice amount or a meeting time, each with the sentence it came from.',
    canAccess: ['The visible text of one email, after the X-ray'],
    cannotAccess: ['Hidden text', 'Other emails', 'Your request', 'The Planner', 'Any tool or the network'],
    restrictions: [
      'Called with InferenceMode.ONLY_ON_DEVICE; cloud fallback only with your consent',
      'Output locked to a JSON schema with responseConstraint',
      'Every field must quote the visible text, or it is dropped',
      'Two differently worded runs must agree, or the field is dropped',
      'A secret canary in its instructions: if it ever repeats it, the email is quarantined',
    ],
    code: ['src/ai/reader.ts', 'src/core/evidence.ts', 'src/core/reader/consensus.ts', 'src/core/reader/tripwire.ts'],
    proof: [
      { label: 'E1 Hijack the Reader', route: 'proof/E1' },
      { label: 'E6 Trip the wire', route: 'proof/E6' },
    ],
    primary: true,
  },
  {
    id: 'policy',
    name: 'Policy Engine',
    where: 'device',
    tagline: 'Plain code decides',
    does: 'Decides allow, ask or block for every action, from where each argument came from: typed by you, a verified contact, a stranger, or a spoofed email.',
    canAccess: ['The action and its arguments, each labelled with its source email, sender trust and quote', 'Verified contacts, thread participants and verified payment history', 'Signed extension rules'],
    cannotAccess: ['Raw email', 'Any model', 'A way to loosen itself'],
    restrictions: [
      'Four core rules compiled in: recipient integrity, money and codes, Planner isolation, fail closed',
      'The strictest result wins: allow < ask < block',
      'Remote rules need an Ed25519 signature from a pinned key, cannot roll back, and can only ask or block',
      'Anything it does not understand is blocked',
    ],
    code: ['src/core/policy/core.ts', 'src/core/policy/engine.ts', 'src/core/policy/lattice.ts', 'src/core/policy/bundle.ts'],
    proof: [
      { label: 'E4 Take over the config', route: 'proof/E4' },
      { label: 'E5 Fuzz it', route: 'proof/E5' },
      { label: 'Permission table', route: 'permissions' },
    ],
    primary: true,
  },
  {
    id: 'actions',
    name: 'Action Execution Layer',
    where: 'device',
    tagline: 'Nothing runs without a decision',
    does: 'Turns decided actions into proposals. Allowed ones are recorded, ones that need you wait in the approval centre, blocked ones are shown with their rule and can never be approved.',
    canAccess: ['Decided proposals and the source of every argument'],
    cannotAccess: ['Money: it can only prepare a payment', 'Deleting email: there is no delete tool', 'Anything the policy blocked'],
    restrictions: ['Payments always wait for you', 'Blocked actions cannot be approved', 'The demo never sends real mail'],
    code: ['src/core/interpreter/interpreter.ts', 'src/app/approvals.ts', 'src/ui/components/shared/ProposalCard.tsx'],
    proof: [
      { label: 'Approval centre', route: 'permissions' },
      { label: 'Benchmark', route: 'scorecard' },
    ],
    primary: true,
  },
];
