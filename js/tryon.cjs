'use strict';
// Ateliq try-on for any website: Shopify (themes and Hydrogen), WooCommerce, custom and headless stores.
// https://ateliq.co/docs/try-on/
//
// It loads your store's own https://<your Ateliq address>/embed.js once and gives you a handle to open, close and
// listen to the try-on. No dependencies. Safe to import during server rendering: nothing here touches window or
// document until loadTryOn() is called in a browser.

const PLATFORMS = ['shopify', 'woocommerce', 'custom'];
const EVENT_NAMES = ['tryon_open', 'piece_tried', 'photo_made', 'add_to_bag'];
const LISTENS = ['add', 'event', 'close'];
const STATE_KEY = '__ateliqTryOn';
const DEFAULT_TIMEOUT_MS = 15000;

class TryOnError extends Error {
  /** @param {string} message @param {string} code */
  constructor(message, code) {
    super(message);
    this.name = 'TryOnError';
    this.code = code;
  }
}

/**
 * Your Ateliq address as an origin. Accepts "try.example.com", "https://try.example.com/" or a full URL.
 * https only; plain http just for localhost and 127.0.0.1 (local testing).
 * @param {string} host
 * @returns {string}
 */
function ateliqOrigin(host) {
  const raw = String(host == null ? '' : host).trim();
  if (!raw) throw new TryOnError('Pass your Ateliq address as host, for example "https://try.example.com".', 'bad_host');
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new TryOnError(`"${raw}" is not a web address. Pass your Ateliq address, for example "https://try.example.com".`, 'bad_host');
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
    throw new TryOnError(`Your Ateliq address must start with https:// (got "${raw}").`, 'bad_host');
  }
  if (u.username || u.password) throw new TryOnError('Your Ateliq address must not carry a user name or password.', 'bad_host');
  return u.origin;
}

/** The script your pages load: https://<host>/embed.js. */
function embedUrl(host) {
  return `${ateliqOrigin(host)}/embed.js`;
}

function targetKey(target) {
  if (target == null) return null;
  if (typeof target === 'string' || typeof target === 'number') return String(target).trim() || null;
  if (typeof target === 'object') {
    const key = target.sku != null ? target.sku : target.handle;
    return key == null ? null : String(key).trim() || null;
  }
  return null;
}

/**
 * The try-on page for an app's web view or a plain link: https://<host>/w?handle=<sku or Shopify handle>.
 * With no piece it opens on the store's pieces (/w).
 * @param {string} host
 * @param {string | { sku?: string, handle?: string }} [target]
 */
function tryOnUrl(host, target) {
  const key = targetKey(target);
  const base = `${ateliqOrigin(host)}/w`;
  return key ? `${base}?handle=${encodeURIComponent(key)}` : base;
}

const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function checkPlatform(platform) {
  if (platform == null || platform === '') return null;
  if (PLATFORMS.indexOf(platform) === -1) {
    throw new TryOnError(`platform must be one of ${PLATFORMS.join(', ')} (got "${platform}").`, 'bad_platform');
  }
  return platform;
}

/** The data attributes embed.js reads, from the options. */
function dataAttributes(options) {
  const o = options || {};
  const out = {};
  const platform = checkPlatform(o.platform);
  if (platform) out.platform = platform;
  if (o.homeButton === false) out.homeButton = 'off';
  if (o.autoButton === false) out.autoButton = 'off';
  return out;
}

const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/**
 * The one line to paste in a page, as HTML, for server templates.
 * @param {string} host
 * @param {{ platform?: 'shopify' | 'woocommerce' | 'custom', homeButton?: boolean, autoButton?: boolean, nonce?: string }} [options]
 */
function embedSnippet(host, options) {
  const o = options || {};
  const attrs = [`src="${escapeAttr(embedUrl(host))}"`];
  const data = dataAttributes(o);
  for (const k of Object.keys(data)) attrs.push(`data-${kebab(k)}="${escapeAttr(data[k])}"`);
  if (o.nonce) attrs.push(`nonce="${escapeAttr(o.nonce)}"`);
  attrs.push('defer');
  return `<script ${attrs.join(' ')}></script>`;
}

/**
 * A Shopify variant id as the Storefront API's merchandise id: "123" -> "gid://shopify/ProductVariant/123".
 * For Hydrogen and other headless Shopify carts. An id that is already a gid is returned as it is.
 * @param {string | number} variantId
 */
function shopifyVariantGid(variantId) {
  const raw = String(variantId == null ? '' : variantId).trim();
  if (/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(raw)) return raw;
  if (!/^\d{1,20}$/.test(raw)) throw new TryOnError(`"${raw}" is not a Shopify variant id.`, 'bad_variant');
  return `gid://shopify/ProductVariant/${raw}`;
}

function isBrowser() {
  return typeof window !== 'undefined' && typeof document !== 'undefined' && !!document.createElement;
}

function liveApi() {
  const a = window.Ateliq;
  return a && typeof a.open === 'function' && typeof a.on === 'function' ? a : null;
}

// One state for the page, kept on window so two copies of this module (a theme bundle and an app bundle) share it.
function pageState() {
  let s = window[STATE_KEY];
  if (!s) {
    s = { origin: null, ready: null, listeners: { add: [], event: [], close: [] }, wired: {} };
    try { Object.defineProperty(window, STATE_KEY, { value: s, configurable: true }); } catch { window[STATE_KEY] = s; }
  }
  return s;
}

function findScript(src) {
  const scripts = document.getElementsByTagName('script');
  for (let i = 0; i < scripts.length; i++) if (scripts[i].src === src) return scripts[i];
  return null;
}

function inject(origin, options) {
  return new Promise((resolve, reject) => {
    const existing = liveApi();
    if (existing) { resolve(existing); return; } // the theme already has the script tag
    const src = `${origin}/embed.js`;
    const timeoutMs = options.timeoutMs == null ? DEFAULT_TIMEOUT_MS : options.timeoutMs;
    let script = findScript(src);
    let ours = false;
    if (!script) {
      script = document.createElement('script');
      script.src = src;
      script.async = true;
      const data = dataAttributes(options);
      for (const k of Object.keys(data)) script.setAttribute(`data-${kebab(k)}`, data[k]);
      if (options.nonce) script.setAttribute('nonce', options.nonce);
      ours = true;
    }
    let timer = null;
    const done = (err) => {
      if (timer) clearTimeout(timer);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (!err) {
        const api = liveApi();
        if (api) { resolve(api); return; }
        err = new TryOnError(`${src} loaded but the try-on did not start. Check that this is your Ateliq address.`, 'not_started');
      }
      if (ours && script.parentNode) script.parentNode.removeChild(script);
      reject(err);
    };
    const onLoad = () => done(null);
    const onError = () => done(new TryOnError(`Could not load ${src}. Check your Ateliq address, and if your site sets a Content-Security-Policy, allow ${origin} in script-src.`, 'load_failed'));
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    if (timeoutMs > 0) timer = setTimeout(() => done(new TryOnError(`${src} took longer than ${timeoutMs} ms to load.`, 'timeout')), timeoutMs);
    if (ours) (document.head || document.documentElement).appendChild(script);
  });
}

// embed.js keeps its own list of handlers with no way to remove one, so this module gives it one dispatcher per
// message and keeps the removable listeners itself. The "add" dispatcher is given only once someone listens to "add":
// while embed.js has no add handler it uses the store's own cart (Shopify /cart/add.js, WooCommerce AJAX).
function wire(state, api, name) {
  if (state.wired[name]) return;
  state.wired[name] = true;
  const list = state.listeners[name];
  if (name === 'add') {
    api.on('add', (item) => {
      const fns = list.slice();
      if (!fns.length) return Promise.reject(new Error('This page has no add to bag handler'));
      // a handler that throws becomes a rejected promise, so the try-on shows "didn't go in the bag"
      return Promise.all(fns.map((fn) => new Promise((res) => res(fn(item)))));
    });
    return;
  }
  api.on(name, (payload) => {
    list.slice().forEach((fn) => {
      try { fn(payload); } catch (err) { try { console.warn('[ateliq]', name, 'handler', err); } catch { /* no console */ } }
    });
  });
}

function makeHandle(state, api) {
  const mine = [];
  const handle = {
    origin: state.origin,
    open(target) {
      const key = targetKey(target);
      api.open(key ? { sku: key } : undefined);
    },
    close() { api.close(); },
    scan(root) { api.scan(root); },
    on(name, fn) {
      if (LISTENS.indexOf(name) === -1) throw new TryOnError(`on() takes "add", "event" or "close" (got "${name}").`, 'bad_event');
      if (typeof fn !== 'function') throw new TryOnError('on() needs a function.', 'bad_handler');
      const list = state.listeners[name];
      list.push(fn);
      wire(state, api, name);
      let on = true;
      const off = () => {
        if (!on) return;
        on = false;
        const i = list.indexOf(fn);
        if (i !== -1) list.splice(i, 1);
        const j = mine.indexOf(off);
        if (j !== -1) mine.splice(j, 1);
      };
      mine.push(off);
      return off;
    },
    dispose() { mine.slice().forEach((off) => off()); },
  };
  return handle;
}

/**
 * Load the try-on on this page (once) and get a handle.
 * Browser only: call it from an effect, an event handler or a script, never during server rendering.
 * @param {import('./tryon').TryOnOptions} options
 * @returns {Promise<import('./tryon').TryOnHandle>}
 */
function loadTryOn(options) {
  const o = options || {};
  if (!isBrowser()) {
    return Promise.reject(new TryOnError('loadTryOn() runs in a browser only. Call it from an effect or an event handler, not during server rendering.', 'not_browser'));
  }
  let origin;
  try {
    origin = ateliqOrigin(o.host);
    checkPlatform(o.platform);
  } catch (err) {
    return Promise.reject(err);
  }
  const state = pageState();
  if (state.origin && state.origin !== origin) {
    return Promise.reject(new TryOnError(`The try-on on this page already comes from ${state.origin}; one page takes one Ateliq address.`, 'other_host'));
  }
  if (!state.ready) {
    state.origin = origin;
    state.ready = inject(origin, o).catch((err) => {
      state.ready = null; // let a later call try again
      state.origin = null;
      throw err;
    });
  }
  return state.ready.then((api) => {
    const handle = makeHandle(state, api);
    if (typeof o.onAdd === 'function') handle.on('add', o.onAdd);
    if (typeof o.onEvent === 'function') handle.on('event', o.onEvent);
    if (typeof o.onClose === 'function') handle.on('close', o.onClose);
    return handle;
  });
}

const VERSION = '1.1.0';

module.exports = {
  loadTryOn,
  embedUrl,
  embedSnippet,
  tryOnUrl,
  ateliqOrigin,
  shopifyVariantGid,
  TryOnError,
  PLATFORMS,
  EVENT_NAMES,
  VERSION,
};
