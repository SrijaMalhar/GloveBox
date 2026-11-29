import type { World } from '../../../app/world';
import type { IconName } from '../../components/ui/Icon';

export interface NavItem {
  page: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  short: string;
  icon: IconName;
  section: 'Assistant' | 'Tools' | 'Evidence' | 'System';
  /** One line for the command palette. */
  hint: string;
  /** Shown in the phone tab bar; the rest live under More. */
  primary?: boolean;
}

export const NAV: NavItem[] = [
  { page: 'inbox', label: 'Inbox', short: 'Inbox', icon: 'inbox', section: 'Assistant', primary: true, hint: 'Every message scored on this device, with an X-ray of hidden text' },
  { page: 'ask', label: 'Ask', short: 'Ask', icon: 'ask', section: 'Assistant', primary: true, hint: 'Give Glovebox a job and watch the run trace' },
  { page: 'invoices', label: 'BEC Shield', short: 'Shield', icon: 'shield', section: 'Assistant', primary: true, hint: 'Payment requests checked against verified bank history' },
  { page: 'requests', label: 'Requests', short: 'Requests', icon: 'requests', section: 'Assistant', hint: 'Things people asked for, with every field traced to the email' },
  { page: 'inspect', label: 'Inspect', short: 'Inspect', icon: 'inspect', section: 'Tools', hint: 'Paste or drop any email and see what it hides' },
  { page: 'radar', label: 'Lookalike Radar', short: 'Radar', icon: 'radar', section: 'Tools', hint: 'Every domain an attacker could register to pass as yours' },
  { page: 'proof', label: 'Proof Mode', short: 'Proof', icon: 'proof', section: 'Evidence', primary: true, hint: 'Six experiments that hand an attacker one component each' },
  { page: 'scorecard', label: 'Scorecard', short: 'Score', icon: 'scorecard', section: 'Evidence', hint: 'A naive agent and Glovebox on the same inbox' },
  { page: 'arena', label: 'Arena', short: 'Arena', icon: 'arena', section: 'Evidence', hint: 'Write the email you think gets through' },
  { page: 'status', label: 'Status', short: 'Status', icon: 'status', section: 'System', hint: 'Models, policy bundle and the egress audit' },
];

/** Emails a person should look at twice: not a verified contact, or carrying hidden instructions. */
export function flaggedEmails(world: World): string[] {
  return world.inbox
    .filter((e) => {
      const tier = world.trust.get(e.id)?.tier;
      const scan = world.views.get(e.id)?.scan;
      const hidden = (scan?.instructionCount ?? 0) + (scan?.unicode.filter((f) => f.kind === 'tag_smuggling').length ?? 0);
      return tier === 'lookalike' || tier === 'unauthenticated' || hidden > 0;
    })
    .map((e) => e.id);
}
