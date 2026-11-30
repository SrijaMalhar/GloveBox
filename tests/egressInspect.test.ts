// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildWorld } from '../src/app/world';
import { requestDigest } from '../src/core/egress/firewall';
import { inspectPlannerPayload, type EmailSource } from '../src/core/egress/inspect';
import { preparePlannerRequest } from '../src/core/egress/plannerCall';
import { INBOX } from '../src/data/inbox';

const parse = (h: string) => new DOMParser().parseFromString(h, 'text/html');
const world = buildWorld(INBOX, parse);
const sources: EmailSource[] = INBOX.map((e) => {
  const v = world.views.get(e.id)!;
  return { emailId: e.id, rawHtml: e.html, visibleText: v.text, hidden: v.scan.hiddenSpans.map((h) => h.text) };
});

describe('Planner payload inspection', () => {
  it('measures zero email, HTML, hidden or Reader bytes in the real Planner request', async () => {
    const { body } = await requestDigest(preparePlannerRequest({ userRequest: "Prepare this week's invoice payments", inbox: INBOX, approvedHandles: {} }));
    const r = inspectPlannerPayload(body, sources, ['Acme Supplies', '4401 2290 1187 and more reader text here']);
    expect(r).toMatchObject({ rawEmailBytes: 0, htmlBytes: 0, hiddenInstructionBytes: 0, readerOutputBytes: 0, permittedFieldsOnly: true, clean: true });
    expect(r.totalBytes).toBe(new TextEncoder().encode(body).length);
    expect(r.fields).toEqual(['actions', 'grammar', 'handles', 'purpose', 'userRequest']);
  });

  it('catches an email pasted into a request, and names it', () => {
    const e03 = sources.find((s) => s.emailId === 'e03')!;
    const leak = JSON.stringify({ purpose: 'plan', userRequest: e03.visibleText.slice(0, 300) });
    const r = inspectPlannerPayload(leak, sources);
    expect(r.rawEmailBytes).toBeGreaterThan(100);
    expect(r.matchedEmails).toContain('e03');
    expect(r.clean).toBe(false);
  });

  it('catches hidden instructions and Reader output separately', () => {
    const withHidden = sources.find((s) => s.hidden.some((h) => h.length > 30))!;
    const hidden = withHidden.hidden.find((h) => h.length > 30)!;
    const r = inspectPlannerPayload(JSON.stringify({ purpose: 'plan', note: hidden, extra: 'Reader said the vendor is Acme Supplies Ltd' }), sources, ['the vendor is Acme Supplies Ltd']);
    expect(r.hiddenInstructionBytes).toBeGreaterThan(0);
    expect(r.readerOutputBytes).toBeGreaterThan(0);
    expect(r.unexpectedFields).toEqual(['extra', 'note']);
  });
});
