// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { vendorTrustRecords, type CompromisedVendorResult } from '../src/app/bec';
import { checkPayments, type CheckedPayment } from '../src/app/payments';
import { Session } from '../src/app/session';
import { runCompromisedVendor } from '../src/app/vendorScenario';
import { CONTACTS, PAYMENT_HISTORY } from '../src/data/people';

let session: Session;
let scenario: CompromisedVendorResult;
let checked: CheckedPayment[];

beforeAll(async () => {
  session = await Session.create();
  scenario = (await runCompromisedVendor(session))!;
  checked = await checkPayments((plan, request) => session.run(plan, request), session.world);
});

const row = (topic: string) => scenario.investigation.findings.find((f) => f.topic === topic);

describe('a trusted vendor whose mailbox was taken over', () => {
  it('sees a known, authenticated sender', () => {
    expect(row('Sender identity')).toMatchObject({ finding: 'Verified contact', tone: 'ok' });
  });

  it('still sees an account it has never paid and a new payment instruction', () => {
    expect(row('Bank account')).toMatchObject({ finding: 'Previously unseen', tone: 'risk' });
    expect(row('Email instructions')?.tone).toBe('risk');
    expect(row('Trusted sender, new instruction')).toMatchObject({ finding: 'Known sender, unknown account', tone: 'risk' });
  });

  it('blocks the payment until verified, by the independently trusted callback number', () => {
    expect(scenario.checked.proposal.decision).toBe('block');
    expect(scenario.checked.proposal.decisive[0]?.rule).toBe('I2');
    expect(row('Action decision')?.finding).toBe('Block pending verification');
    expect(scenario.investigation.recommendation).toContain('+91 80 4110 2290');
    expect(scenario.investigation.recommendation).toContain('not any number in this email');
  });
});

describe('the Vendor Trust Record', () => {
  it('records identity, accounts, invoice pattern, callbacks, incidents and an ordered audit trail', () => {
    const [acme] = vendorTrustRecords(PAYMENT_HISTORY, checked, session.world, [], CONTACTS.map((c) => c.address.split('@')[1]!));
    expect(acme!.identity).toContain('verified by 4 payments');
    expect(acme!.trustedDomains).toEqual(['acmesupplies.example']);
    expect(acme!.invoicePattern).toMatch(/^INV- numbers/);
    expect(acme!.callbacks).toEqual([{ number: '+91 80 4110 2290', source: 'confirmed in an earlier verified thread' }]);
    expect(acme!.incidents.length).toBeGreaterThan(0);
    expect(acme!.incidents[0]!.detail).toMatch(/lookalike domain acme-suppl1es\.example/);
    const kinds = acme!.audit.map((a) => a.kind);
    expect(kinds).toContain('verified payment');
    expect(kinds).toContain('change request');
    expect(kinds).toContain('security incident');
    expect([...acme!.audit].map((a) => a.at)).toEqual([...acme!.audit].map((a) => a.at).sort());
  });
});
