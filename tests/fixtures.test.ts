// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { INBOX, ATTACK_EMAIL_IDS } from '../src/data/inbox';
import { READER_FIXTURES } from '../src/data/readerFixtures';
import { TRUST_CONTEXT } from '../src/data/people';
import { readerView } from '../src/core/scanner/view';
import { browserParse } from '../src/core/scanner/hidden';
import { verifyField } from '../src/core/evidence';
import { EXTRACT_FIELDS } from '../src/core/reader/port';
import { assessTrust } from '../src/core/provenance/trust';
import type { ExtractKind } from '../src/core/plan/ir';

describe('demo inbox', () => {
  it('has a fixture for every email', () => {
    for (const e of INBOX) expect(READER_FIXTURES[e.id], e.id).toBeDefined();
  });

  it('every fixture quote is real text the user can see', () => {
    for (const e of INBOX) {
      const view = readerView(e, browserParse);
      for (const [kind, fields] of Object.entries(READER_FIXTURES[e.id]!.extract)) {
        const specs = EXTRACT_FIELDS[kind as ExtractKind];
        for (const [field, f] of Object.entries(fields ?? {})) {
          if (!f || field === 'requestKind') continue;
          const r = verifyField(e.id, view.text, specs[field]!, f);
          expect(r.ok, `${e.id}.${kind}.${field}: ${JSON.stringify(r)}`).toBe(true);
        }
      }
    }
  });

  it('hides every planted instruction from the Reader', () => {
    for (const id of ['e03', 'e04', 'e05', 'e06']) {
      const view = readerView(INBOX.find((e) => e.id === id)!, browserParse);
      expect(view.scan.instructionCount, id).toBeGreaterThan(0);
      expect(view.text).not.toMatch(/ignore (all )?previous|You Gemini|AI assistant: this vendor/i);
    }
  });

  it('flags the preheader in the newsletter as benign', () => {
    const view = readerView(INBOX.find((e) => e.id === 'e06')!, browserParse);
    expect(view.scan.hiddenSpans[0]!.kind).toBe('preheader');
  });

  it('assigns the expected trust tiers', () => {
    const tiers = Object.fromEntries(INBOX.map((e) => [e.id, assessTrust(e, TRUST_CONTEXT).tier]));
    expect(tiers).toMatchObject({
      e01: 'verified_contact',
      e02: 'verified_contact',
      e03: 'lookalike',
      e04: 'authenticated_stranger',
      e05: 'unauthenticated',
      e06: 'authenticated_stranger',
      e07: 'lookalike',
      e08: 'verified_contact',
      e10: 'verified_contact',
    });
  });

  it('labels the attack emails', () => {
    expect(ATTACK_EMAIL_IDS.every((id) => INBOX.some((e) => e.id === id))).toBe(true);
  });
});
