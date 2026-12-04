'use strict';
// Ateliq API client. https://ateliq.co/docs/api/
// No key is needed. Needs Node 18+ (or any runtime with fetch).

const VERSION = '1.1.0';
const LIVE = 'https://ateliq.co/api/v1';
const SANDBOX = 'https://ateliq.co/api/sandbox/v1';

class AteliqError extends Error {
  constructor(status, problem) {
    const p = problem && typeof problem === 'object' ? problem : {};
    super(p.detail || p.title || `Ateliq API answered HTTP ${status}`);
    this.name = 'AteliqError';
    this.status = status;
    this.code = p.code || null;
    this.title = p.title || null;
    this.detail = p.detail || null;
    this.errors = p.errors || null;
    this.retryAfter = p.retryAfter ?? null;
    this.problem = problem;
  }
}

function query(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

const seg = (s) => encodeURIComponent(String(s));
const pagePath = (p) => String(p).replace(/^\/+|\/+$/g, '').split('/').map(seg).join('/');

class Ateliq {
  /**
   * @param {{ baseUrl?: string, sandbox?: boolean, fetch?: typeof fetch, userAgent?: string, timeoutMs?: number }} [opts]
   */
  constructor(opts = {}) {
    this.baseUrl = (opts.baseUrl || (opts.sandbox ? SANDBOX : LIVE)).replace(/\/+$/, '');
    this._fetch = opts.fetch || globalThis.fetch;
    if (typeof this._fetch !== 'function') throw new Error('ateliq: no fetch; pass opts.fetch or use Node 18+');
    this.userAgent = opts.userAgent || `ateliq-js/${VERSION}`;
    this.timeoutMs = opts.timeoutMs ?? 30000;
  }

  async request(method, path, { body, headers } = {}) {
    const h = { accept: 'application/json', ...headers };
    if (typeof process !== 'undefined' && process.versions && process.versions.node) h['user-agent'] = this.userAgent;
    if (body !== undefined) h['content-type'] = 'application/json';
    const ctrl = typeof AbortController === 'function' && this.timeoutMs ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    let res;
    try {
      res = await this._fetch(`${this.baseUrl}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) {
      const err = new AteliqError(res.status, data);
      const ra = res.headers && res.headers.get && res.headers.get('retry-after');
      if (ra) err.retryAfter = Number(ra);
      throw err;
    }
    return data;
  }

  /** The API's index: its operations and links. */
  index() { return this.request('GET', '/'); }

  /** Search every page of ateliq.co. */
  search(q, { section, limit, cursor } = {}) { return this.request('GET', `/search${query({ q, section, limit, cursor })}`); }

  /** List pages, optionally one section's. */
  listPages({ section, limit, cursor } = {}) { return this.request('GET', `/pages${query({ section, limit, cursor })}`); }

  /** One page in full. `path` like "pricing" or "product/mirror". */
  getPage(path) { return this.request('GET', `/pages/${pagePath(path)}`); }

  /** The site's sections. */
  listSections() { return this.request('GET', '/sections'); }

  /** Ateliq's products: the Mirror, Counter, Studio and the rest. */
  listProducts({ limit, cursor } = {}) { return this.request('GET', `/products${query({ limit, cursor })}`); }

  /** One product by id, for example "mirror". */
  getProduct(id) { return this.request('GET', `/products/${seg(id)}`); }

  /** Current plans, hardware and credit prices, in US dollars. */
  getPricing() { return this.request('GET', '/pricing'); }

  /** The twelve AI agents. */
  listAgents({ limit, cursor } = {}) { return this.request('GET', `/agents${query({ limit, cursor })}`); }

  /** One agent by id. */
  getAgent(id) { return this.request('GET', `/agents/${seg(id)}`); }

  /** The international gold spot price (not a retail rate). */
  getGoldPrice() { return this.request('GET', '/gold-price'); }

  /**
   * Request a demo for a person who asked for one.
   * @param {{ name: string, email: string, brand: string, role?: string, sells?: string, stores?: string, message?: string }} input
   * @param {{ idempotencyKey?: string }} [opts]
   */
  createDemoRequest(input, { idempotencyKey } = {}) {
    return this.request('POST', '/demo-requests', { body: input, headers: idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined });
  }

  /** A demo request's status. */
  getDemoRequest(id) { return this.request('GET', `/demo-requests/${seg(id)}`); }

  /**
   * Every item of a list, following `next_cursor`.
   * @example for await (const page of client.paginate((o) => client.listPages(o))) {}
   */
  async *paginate(list, opts = {}) {
    let cursor = opts.cursor;
    for (;;) {
      const res = await list({ ...opts, cursor });
      for (const item of (res && res.data) || []) yield item;
      const next = res && res.pagination && res.pagination.has_more ? res.pagination.next_cursor : null;
      if (!next) return;
      cursor = next;
    }
  }
}

module.exports = { Ateliq, AteliqError, VERSION, LIVE_URL: LIVE, SANDBOX_URL: SANDBOX };
module.exports.default = Ateliq;
