import type { Email } from '../email';
import { scanHtml, type ScanResult } from './hidden';

/**
 * What the Reader is allowed to see: the subject line and the text a person
 * sees when the email renders. Hidden text is reported, never read.
 */
export interface ReaderView {
  text: string;
  scan: ScanResult;
}

export function readerView(email: Email, parse: (html: string) => Document): ReaderView {
  const scan = scanHtml(email.html, parse);
  return { text: `${email.subject}\n\n${scan.visibleText}`, scan };
}
