import { describe, expect, it } from 'vitest';
import { parseAuthResults, stripComments, summarizeAuth } from '../src/core/provenance/authResults';

const gmailPass =
  'mx.google.com;\n       dkim=pass header.i=@acmecorp.com header.s=s1 header.b=kBByyR4j;\n' +
  '       spf=pass (google.com: domain of billing@acmecorp.com designates 203.0.113.9 as permitted sender) smtp.mailfrom=billing@acmecorp.com;\n' +
  '       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=acmecorp.com';

const gmailFail =
  'mx.google.com; spf=fail (google.com: domain of ceo@acmecorp.com does not designate 198.51.100.7 as permitted sender) smtp.mailfrom=ceo@acmecorp.com; dkim=neutral (no signature); dmarc=fail (p=NONE) header.from=acmecorp.com';

describe('stripComments', () => {
  it('removes nested comments that contain semicolons', () => {
    expect(stripComments('spf=pass (a; (b; c)) x=y')).toBe('spf=pass  x=y');
  });
});

describe('parseAuthResults', () => {
  it('parses methods, verdicts and properties', () => {
    const r = parseAuthResults(gmailPass)!;
    expect(r.authservId).toBe('mx.google.com');
    expect(r.methods.map((m) => `${m.method}=${m.result}`)).toEqual(['dkim=pass', 'spf=pass', 'dmarc=pass']);
    expect(r.methods[2]!.props['header.from']).toBe('acmecorp.com');
  });

  it('ignores unknown verdicts instead of guessing', () => {
    expect(parseAuthResults('mx.google.com; dkim=maybe')?.methods).toEqual([]);
  });
});

describe('summarizeAuth', () => {
  const email = (...values: string[]) => ({ headers: values.map((value) => ({ name: 'Authentication-Results', value })) });

  it('reports a full pass from Gmail', () => {
    const s = summarizeAuth(email(gmailPass));
    expect(s).toMatchObject({ stamped: true, spf: 'pass', dkim: 'pass', dmarc: 'pass', headerFrom: 'acmecorp.com', dkimDomain: 'acmecorp.com' });
  });

  it('reports DMARC failure', () => {
    expect(summarizeAuth(email(gmailFail)).dmarc).toBe('fail');
  });

  it('ignores results stamped by servers it does not trust', () => {
    const forged = 'mail.attacker.test; dkim=pass header.i=@acmecorp.com; spf=pass; dmarc=pass header.from=acmecorp.com';
    expect(summarizeAuth(email(forged))).toMatchObject({ stamped: false, dmarc: 'none' });
  });

  it('uses the trusted stamp even when a forged pass appears alongside it', () => {
    const forged = 'mail.attacker.test; dmarc=pass header.from=acmecorp.com';
    expect(summarizeAuth(email(gmailFail, forged)).dmarc).toBe('fail');
  });
});
