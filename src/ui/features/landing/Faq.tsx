import type { ReactNode } from 'react';
import { REPO_URL } from './icons';

const QUESTIONS: Array<{ q: string; a: ReactNode }> = [
  {
    q: 'Does Gemini in the cloud ever see my email?',
    a: (
      <>
        No. The cloud Planner receives your request and the list of actions it may use. The code that builds that request accepts only text that did not
        come from an email, checked when the code is compiled and again when it runs. Proof Mode E2 replaces your whole inbox with attacks and shows the
        request is byte-for-byte identical.
      </>
    ),
  },
  {
    q: 'What if my device cannot run Gemini Nano?',
    a: (
      <>
        Glovebox falls back to a rule-based reader on your device. It only uses a cloud model to read email if you switch that on yourself on the Status
        page, and every such request is listed in the egress audit with its size and hash.
      </>
    ),
  },
  {
    q: 'Can an email from someone I trust still trick it?',
    a: (
      <>
        Trust in a sender does not carry over to what their email asks for. If a real contact’s account is hacked and asks you to forward an invoice to a
        new address or pay a new account, that address or account came from an email, so it is blocked or held for you. Try it in the Arena.
      </>
    ),
  },
  {
    q: 'Does Glovebox send anything on its own?',
    a: (
      <>
        Never. It prepares actions and shows where every detail came from. You approve each one. Payments are always held for approval, even to a
        verified vendor.
      </>
    ),
  },
  {
    q: 'Is this connected to my real inbox?',
    a: (
      <>
        Not yet. The demo inbox is synthetic, built from published attack techniques. The security core works on a provider-neutral email format, so a
        Gmail connector is the next step.
      </>
    ),
  },
  {
    q: 'What does replay mode mean?',
    a: (
      <>
        When no Firebase project is configured, the Reader and Planner use recorded outputs instead of live models. This is labelled on every page.
        Sender checks, the X-ray, evidence checks, the interpreter, the policy and Proof Mode run the same code either way.
      </>
    ),
  },
  {
    q: 'Where can I read the full security model?',
    a: (
      <>
        In <a href={`${REPO_URL}/blob/main/SECURITY.md`}>SECURITY.md</a>, with the adversaries, each guarantee, how it is enforced and tested, and the
        known limitations.
      </>
    ),
  },
];

export function Faq() {
  return (
    <section id="faq" tabIndex={-1} className="site-section" aria-labelledby="faq-title">
      <div className="site-container faq-grid">
        <div className="section-head">
          <h2 id="faq-title">Questions people ask.</h2>
        </div>
        <div className="faq-list">
          {QUESTIONS.map((item) => (
            <details key={item.q} className="faq-item">
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
