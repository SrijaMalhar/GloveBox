/**
 * Network tripwire: an independent check on what the page actually sends.
 *
 * The egress firewall proves by construction that the Planner request holds
 * no email. This module watches the other side of the boundary: every
 * fetch, XMLHttpRequest and beacon the page makes, and the destination of
 * every other resource load. While the private Reader runs, a request that
 * carries email text, or that reaches a model endpoint when the Reader is
 * restricted to the device, is blocked and the run is stopped.
 *
 * What it cannot see: traffic from service workers, extensions, the browser
 * itself (including Chrome's own Gemini Nano download), and the bodies of
 * plain resource loads. Those limits are reported, not hidden.
 */

export type Channel = 'fetch' | 'xhr' | 'beacon' | 'resource';

export interface NetworkObservation {
  at: string;
  channel: Channel;
  url: string;
  host: string;
  method: string;
  /** Body size when it could be read; null when there was none or it could not be inspected. */
  bytes: number | null;
  inspected: boolean;
  allowedHost: boolean;
  /** The private window that was open, if any. */
  window: string | null;
  carriesEmail: boolean;
  blocked: boolean;
}

export interface TripwireViolation {
  at: string;
  event: string;
  expected: string;
  actual: string;
  action: string;
  stopped: boolean;
  observation: NetworkObservation;
}

/** Destinations the app is built to talk to; mirrors connect-src in index.html. */
export const ALLOWED_HOST_PATTERNS: readonly string[] = [
  '*.googleapis.com',
  '*.firebaseio.com',
  'www.google.com',
  'www.gstatic.com',
];

/** Endpoints that run cloud models. None may be contacted while the Reader is restricted to the device. */
export const MODEL_HOSTS: readonly string[] = ['firebasevertexai.googleapis.com', 'generativelanguage.googleapis.com', 'aiplatform.googleapis.com'];

export function hostAllowed(host: string, ownHost: string): boolean {
  if (!host || host === ownHost) return true;
  return ALLOWED_HOST_PATTERNS.some((p) => (p.startsWith('*.') ? host.endsWith(p.slice(1)) : host === p));
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Overlapping fragments of a text, used to recognise it inside a request
 * body without keeping a second copy of the whole email around.
 */
export function fingerprints(text: string, size = 40, step = 20, max = 400): string[] {
  const t = squash(text);
  if (t.length < 24) return t.length >= 12 ? [t] : [];
  const out: string[] = [];
  for (let i = 0; i + 24 <= t.length && out.length < max; i += step) out.push(t.slice(i, i + size));
  return out;
}

/** Undo the escaping JSON bodies apply, so a fragment is found whether or not it was JSON-encoded. */
function unescapeJson(body: string): string {
  return body.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\[nrt]/g, ' ').replace(/\\(["\\/])/g, '$1');
}

export function carriesAny(body: string, prints: readonly string[]): boolean {
  if (!body || prints.length === 0) return false;
  const b = squash(unescapeJson(body));
  return prints.some((p) => b.includes(p));
}

interface PrivateWindow {
  label: string;
  prints: readonly string[];
  /** Model hosts that may receive email text in this window (only with consent). */
  emailMayReach: readonly string[];
  forbidModelHosts: boolean;
}

export interface TripwireTarget {
  fetch?: typeof fetch;
  XMLHttpRequest?: typeof XMLHttpRequest;
  navigator?: { sendBeacon?: (url: string | URL, data?: BodyInit | null) => boolean };
  PerformanceObserver?: typeof PerformanceObserver;
  location?: { host: string; href: string };
}

async function readBody(body: unknown): Promise<{ text: string | null; bytes: number | null }> {
  if (body == null) return { text: '', bytes: 0 };
  if (typeof body === 'string') return { text: body, bytes: new TextEncoder().encode(body).length };
  if (body instanceof URLSearchParams) {
    const s = body.toString();
    return { text: s, bytes: s.length };
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const view = body instanceof ArrayBuffer ? new Uint8Array(body) : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return { text: new TextDecoder().decode(view), bytes: view.byteLength };
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) return { text: await body.text(), bytes: body.size };
  return { text: null, bytes: null };
}

export class NetworkTripwire {
  readonly observations: NetworkObservation[] = [];
  readonly violations: TripwireViolation[] = [];
  installed = false;
  /** Why installation failed, when it did. */
  limitation: string | null = null;
  private window: PrivateWindow | null = null;
  private ownHost = '';
  private listeners = new Set<(v: TripwireViolation) => void>();

  onViolation(listener: (v: TripwireViolation) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Wraps fetch, XHR and sendBeacon on the target, and watches resource loads. */
  install(target: TripwireTarget = globalThis as unknown as TripwireTarget): boolean {
    if (this.installed) return true;
    this.ownHost = target.location?.host ?? '';
    const origFetch = target.fetch;
    if (typeof origFetch !== 'function') {
      this.limitation = 'This browser has no fetch to watch.';
      return false;
    }
    const base = target.location?.href ?? 'http://localhost/';

    target.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = typeof Request !== 'undefined' && input instanceof Request ? input : null;
      const url = req ? req.url : String(input instanceof URL ? input.href : input);
      const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
      const body = init?.body !== undefined ? await readBody(init.body) : req && method !== 'GET' && method !== 'HEAD' ? await readBody(await req.clone().text()) : { text: '', bytes: 0 };
      const obs = this.observe('fetch', url, method, body, base);
      if (obs.blocked) throw new TypeError(`Blocked by the network tripwire: ${obs.host}`);
      return origFetch.call(target, input, init);
    }) as typeof fetch;

    const Xhr = target.XMLHttpRequest;
    if (Xhr?.prototype) {
      const open = Xhr.prototype.open;
      const send = Xhr.prototype.send;
      const self = this;
      Xhr.prototype.open = function (this: XMLHttpRequest & { __gbx?: { method: string; url: string } }, method: string, url: string | URL, ...rest: unknown[]) {
        this.__gbx = { method: String(method).toUpperCase(), url: String(url) };
        return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
      } as typeof Xhr.prototype.open;
      Xhr.prototype.send = function (this: XMLHttpRequest & { __gbx?: { method: string; url: string } }, body?: Document | XMLHttpRequestBodyInit | null) {
        const meta = this.__gbx ?? { method: 'GET', url: '' };
        const text = typeof body === 'string' ? body : body == null ? '' : null;
        const obs = self.observe('xhr', meta.url, meta.method, { text, bytes: text === null ? null : new TextEncoder().encode(text).length }, base);
        if (obs.blocked) {
          this.abort();
          return;
        }
        return send.call(this, body);
      };
    }

    const nav = target.navigator;
    if (nav?.sendBeacon) {
      const beacon = nav.sendBeacon.bind(nav);
      nav.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        const text = typeof data === 'string' ? data : data == null ? '' : null;
        const obs = this.observe('beacon', String(url), 'POST', { text, bytes: text === null ? null : text.length }, base);
        return obs.blocked ? false : beacon(url, data);
      };
    }

    const PO = target.PerformanceObserver;
    if (PO) {
      try {
        new PO((list) => {
          for (const e of list.getEntries() as PerformanceResourceTiming[]) {
            if (e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest' || e.initiatorType === 'beacon') continue;
            this.observe('resource', e.name, 'GET', { text: null, bytes: null }, base);
          }
        }).observe({ type: 'resource', buffered: false });
      } catch {
        // Older browsers: resource loads go unwatched, which is reported in the limits above.
      }
    }

    this.installed = true;
    return true;
  }

  /** Opens a private window: from now until end(), email text must not leave the page. */
  begin(label: string, privateTexts: readonly string[], opts: { cloudConsent: boolean }): void {
    this.window = {
      label,
      prints: privateTexts.flatMap((t) => fingerprints(t)),
      emailMayReach: opts.cloudConsent ? MODEL_HOSTS : [],
      forbidModelHosts: !opts.cloudConsent,
    };
  }

  /** Closes the window and returns what happened during it. */
  end(): { observations: NetworkObservation[]; violations: TripwireViolation[] } {
    const label = this.window?.label ?? null;
    this.window = null;
    return { observations: this.observations.filter((o) => o.window === label), violations: this.violations.filter((v) => v.observation.window === label) };
  }

  get active(): string | null {
    return this.window?.label ?? null;
  }

  /** Classifies one outgoing request. Exposed for tests and for the resource observer. */
  observe(channel: Channel, url: string, method: string, body: { text: string | null; bytes: number | null }, base = 'http://localhost/'): NetworkObservation {
    let host = '';
    try {
      host = new URL(url, base).host;
    } catch {
      host = '';
    }
    const w = this.window;
    const carriesEmail = w && body.text ? carriesAny(body.text, w.prints) : false;
    const obs: NetworkObservation = {
      at: new Date().toISOString(),
      channel,
      url: url.split('?')[0]!,
      host,
      method,
      bytes: body.bytes,
      inspected: body.text !== null,
      allowedHost: hostAllowed(host, this.ownHost),
      window: w?.label ?? null,
      carriesEmail,
      blocked: false,
    };

    const violation = (event: string, expected: string, actual: string, block: boolean): void => {
      obs.blocked = block && channel !== 'resource';
      const v: TripwireViolation = {
        at: obs.at,
        event,
        expected,
        actual,
        action: obs.blocked ? 'Request blocked and the run stopped' : 'Run stopped',
        stopped: Boolean(w),
        observation: obs,
      };
      this.violations.push(v);
      for (const l of this.listeners) l(v);
    };

    if (w) {
      if (carriesEmail && !w.emailMayReach.includes(host)) {
        violation('Email text in an outgoing request', 'No email text leaves this device while the Reader runs', `${method} to ${host || 'an unparseable address'} contained text from an email`, true);
      } else if (w.forbidModelHosts && MODEL_HOSTS.includes(host)) {
        violation('Cloud model contacted during on-device reading', 'No request to a cloud model while the Reader is restricted to this device', `${method} to ${host}`, true);
      } else if (!obs.allowedHost) {
        violation('Unexpected network destination', `Only ${ALLOWED_HOST_PATTERNS.join(', ')} or this site`, `${channel} to ${host}`, false);
      } else if (!obs.inspected && channel !== 'resource' && !w.emailMayReach.includes(host)) {
        violation('Request body could not be inspected', 'Every request body during private reading can be checked', `${channel} to ${host} with an unreadable body`, true);
      }
    }
    this.observations.push(obs);
    if (this.observations.length > 500) this.observations.splice(0, this.observations.length - 500);
    return obs;
  }
}
