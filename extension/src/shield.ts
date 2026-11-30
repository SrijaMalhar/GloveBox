import { DEFAULT_TRUSTED_DOMAINS, inspectRaw, trustContextWith, type Inspection } from '../../src/app/inspect';
import { browserParse } from '../../src/core/scanner/hidden';

/**
 * Glovebox Gmail Shield: the checks behind Glovebox's Inspect page, run on
 * the message open in Gmail. Everything happens inside this tab. Nothing is
 * sent anywhere: no model is called and no request is made, so 0 bytes of the
 * message leave the browser.
 */

export const SHIELD_ATTR = 'data-glovebox-shield';

const CONTEXT = trustContextWith(DEFAULT_TRUSTED_DOMAINS);

/** The parts of an open Gmail message the checks need, read from Gmail's own page. */
export interface OpenMessage {
  body: HTMLElement;
  fromName: string;
  fromAddress: string;
  subject: string;
}

/** Finds open messages in Gmail's page: the body (div.a3s), the sender (span.gD[email]) and the subject (h2.hP). */
export function findOpenMessages(doc: Document): OpenMessage[] {
  const subject = doc.querySelector('h2.hP')?.textContent?.trim() ?? '';
  return [...doc.querySelectorAll<HTMLElement>('div.a3s')].map((body) => {
    const container = body.closest('.gs') ?? body.closest('.adn') ?? doc;
    const sender = container.querySelector<HTMLElement>('span.gD[email]');
    return { body, fromName: sender?.getAttribute('name') ?? sender?.textContent?.trim() ?? '', fromAddress: sender?.getAttribute('email') ?? '', subject };
  });
}

/** Builds a minimal message from what Gmail shows, so the same parser as Inspect reads it. Gmail's own authentication results are not on the page, so sender proof is not claimed. */
export function toRawMessage(m: OpenMessage): string {
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ');
  return [`From: ${clean(m.fromName) ? `"${clean(m.fromName).replace(/"/g, '')}" ` : ''}<${clean(m.fromAddress)}>`, `Subject: ${clean(m.subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset="UTF-8"', '', m.body.innerHTML].join('\r\n');
}

export function inspectOpenMessage(m: OpenMessage): Inspection {
  return inspectRaw(toRawMessage(m), CONTEXT, browserParse);
}

const LEVEL_TEXT = { danger: 'Danger', caution: 'Caution', clear: 'No problems found' } as const;
const COLORS = { danger: ['#fbe6e3', '#a1352c'], caution: ['#fdf1d6', '#7a5718'], clear: ['#e6f2ea', '#1f6b3a'] } as const;

/** The badge shown above the message. Built with DOM calls and textContent only: no email text is ever inserted as markup. */
export function renderBadge(doc: Document, x: Inspection): HTMLElement {
  const [bg, ink] = COLORS[x.level];
  const box = doc.createElement('section');
  box.setAttribute(SHIELD_ATTR, x.level);
  box.setAttribute('role', 'status');
  box.style.cssText = `margin:0 0 12px;padding:10px 12px;border-left:4px solid ${ink};background:${bg};color:${ink};font:13px/1.45 system-ui,sans-serif;`;
  const title = doc.createElement('strong');
  title.textContent = `Glovebox Shield: ${LEVEL_TEXT[x.level]}. ${x.headline}`;
  box.append(title);
  const list = doc.createElement('ul');
  list.style.cssText = 'margin:6px 0 0;padding-left:18px;';
  for (const f of x.findings.filter((f) => f.level !== 'clear').slice(0, 5)) {
    const li = doc.createElement('li');
    li.textContent = f.text;
    list.append(li);
  }
  if (list.childElementCount > 0) box.append(list);
  const note = doc.createElement('p');
  note.style.cssText = 'margin:6px 0 0;opacity:.85;';
  note.textContent = 'Checked inside this tab: 0 bytes of this email left your browser. No AI model was called.';
  box.append(note);
  return box;
}

/** Checks every open message that has no badge yet and puts a badge above it. Returns how many were checked. */
export function shieldOpenMessages(doc: Document): number {
  let checked = 0;
  for (const m of findOpenMessages(doc)) {
    if (m.body.previousElementSibling?.hasAttribute(SHIELD_ATTR) || !m.fromAddress) continue;
    m.body.before(renderBadge(doc, inspectOpenMessage(m)));
    checked += 1;
  }
  return checked;
}
