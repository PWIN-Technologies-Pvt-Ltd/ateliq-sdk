'use strict';
const test = require('node:test');
const assert = require('node:assert');
const tryon = require('../tryon.cjs');
const { loadTryOn, embedUrl, embedSnippet, tryOnUrl, ateliqOrigin, shopifyVariantGid, TryOnError } = tryon;

// A tiny stand-in for the browser: enough DOM for loadTryOn, and an embed.js that behaves like the real one
// (window.Ateliq with open/close/on/scan, handlers kept in a list with no way to remove one).
function fakeBrowser({ behaviour = 'ok', existing = false } = {}) {
  const appended = [];
  const embed = { handlers: { add: [], event: [], close: [] }, opened: [], closed: 0, scanned: [] };
  const api = {
    version: '1',
    open: (opts) => embed.opened.push(opts),
    close: () => { embed.closed++; },
    on: (name, fn) => { if (embed.handlers[name] && typeof fn === 'function') embed.handlers[name].push(fn); return api; },
    scan: (root) => embed.scanned.push(root || 'document'),
  };
  // what embed.js does on Add to bag when the page has handlers: Promise.all of them
  embed.add = (item) => Promise.all(embed.handlers.add.map((fn) => fn(item)));
  function makeScript() {
    const listeners = {};
    const attrs = {};
    return {
      tagName: 'SCRIPT', src: '', async: false, parentNode: null, attrs,
      setAttribute(k, v) { attrs[k] = String(v); },
      addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
      removeEventListener(t, fn) { listeners[t] = (listeners[t] || []).filter((f) => f !== fn); },
      fire(t) { (listeners[t] || []).slice().forEach((fn) => fn({ type: t })); },
    };
  }
  const head = {
    appendChild(el) {
      el.parentNode = head;
      appended.push(el);
      setTimeout(() => {
        if (behaviour === 'ok') { global.window.Ateliq = api; el.fire('load'); }
        else if (behaviour === 'error') el.fire('error');
        else if (behaviour === 'no-api') el.fire('load');
        // 'hang': never answers
      }, 0);
      return el;
    },
    removeChild(el) { el.parentNode = null; },
  };
  global.window = existing ? { Ateliq: api } : {};
  global.document = {
    head,
    documentElement: head,
    createElement: (tag) => (tag === 'script' ? makeScript() : {}),
    getElementsByTagName: () => appended,
  };
  return { appended, embed, api };
}

function cleanup() {
  delete global.window;
  delete global.document;
}

test('addresses: origin, embed.js, /w links', () => {
  assert.strictEqual(ateliqOrigin('try.example.com'), 'https://try.example.com');
  assert.strictEqual(ateliqOrigin(' https://try.example.com/some/path?x=1 '), 'https://try.example.com');
  assert.strictEqual(ateliqOrigin('http://localhost:8080'), 'http://localhost:8080');
  assert.throws(() => ateliqOrigin('http://try.example.com'), (e) => e instanceof TryOnError && e.code === 'bad_host');
  assert.throws(() => ateliqOrigin(''), (e) => e.code === 'bad_host');
  assert.throws(() => ateliqOrigin('https://user:pw@try.example.com'), (e) => e.code === 'bad_host');
  assert.strictEqual(embedUrl('try.example.com/'), 'https://try.example.com/embed.js');
  assert.strictEqual(tryOnUrl('try.example.com', 'TS-CH-18'), 'https://try.example.com/w?handle=TS-CH-18');
  assert.strictEqual(tryOnUrl('try.example.com', { sku: 'A B/1' }), 'https://try.example.com/w?handle=A%20B%2F1');
  assert.strictEqual(tryOnUrl('try.example.com', { handle: 'rope-chain' }), 'https://try.example.com/w?handle=rope-chain');
  assert.strictEqual(tryOnUrl('try.example.com'), 'https://try.example.com/w');
});

test('embedSnippet writes the attributes embed.js reads', () => {
  assert.strictEqual(embedSnippet('try.example.com'), '<script src="https://try.example.com/embed.js" defer></script>');
  assert.strictEqual(
    embedSnippet('https://try.example.com', { platform: 'woocommerce', homeButton: false, autoButton: false, nonce: 'n"1' }),
    '<script src="https://try.example.com/embed.js" data-platform="woocommerce" data-home-button="off" data-auto-button="off" nonce="n&quot;1" defer></script>',
  );
  assert.throws(() => embedSnippet('try.example.com', { platform: 'magento' }), (e) => e.code === 'bad_platform');
});

test('shopifyVariantGid', () => {
  assert.strictEqual(shopifyVariantGid('44012345678901'), 'gid://shopify/ProductVariant/44012345678901');
  assert.strictEqual(shopifyVariantGid(7), 'gid://shopify/ProductVariant/7');
  assert.strictEqual(shopifyVariantGid('gid://shopify/ProductVariant/7'), 'gid://shopify/ProductVariant/7');
  assert.throws(() => shopifyVariantGid('abc'), (e) => e.code === 'bad_variant');
});

test('importing and calling on a server is safe', async () => {
  cleanup();
  await assert.rejects(loadTryOn({ host: 'try.example.com' }), (e) => e instanceof TryOnError && e.code === 'not_browser');
});

test('loads embed.js once with the data attributes, and the handle drives window.Ateliq', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser();
  const [h1, h2] = await Promise.all([
    loadTryOn({ host: 'try.example.com', platform: 'custom', homeButton: false }),
    loadTryOn({ host: 'https://try.example.com/' }),
  ]);
  assert.strictEqual(b.appended.length, 1);
  const s = b.appended[0];
  assert.strictEqual(s.src, 'https://try.example.com/embed.js');
  assert.strictEqual(s.async, true);
  assert.deepStrictEqual(s.attrs, { 'data-platform': 'custom', 'data-home-button': 'off' });
  assert.strictEqual(h1.origin, 'https://try.example.com');
  h1.open({ sku: 'TS-CH-18' });
  h2.open('rope-chain');
  h1.open({ handle: 'pearl-drop' });
  h1.open();
  h1.close();
  h1.scan();
  assert.deepStrictEqual(b.embed.opened, [{ sku: 'TS-CH-18' }, { sku: 'rope-chain' }, { sku: 'pearl-drop' }, undefined]);
  assert.strictEqual(b.embed.closed, 1);
  assert.deepStrictEqual(b.embed.scanned, ['document']);
  await assert.rejects(loadTryOn({ host: 'other.example.com' }), (e) => e.code === 'other_host');
});

test('no add handler is given to embed.js until someone listens to "add"', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser();
  const h = await loadTryOn({ host: 'try.example.com', onEvent: () => {} });
  assert.strictEqual(b.embed.handlers.add.length, 0, 'the store cart (Shopify /cart/add.js) stays in charge');
  assert.strictEqual(b.embed.handlers.event.length, 1);
  h.on('add', () => {});
  h.on('add', () => {});
  assert.strictEqual(b.embed.handlers.add.length, 1, 'one dispatcher, however many listeners');
});

test('add listeners: all called, a throw becomes a rejection, off() removes', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser();
  const seen = [];
  const h = await loadTryOn({ host: 'try.example.com', platform: 'custom', onAdd: (item) => { seen.push(['a', item]); return Promise.resolve('ok'); } });
  const off = h.on('add', (item) => { seen.push(['b', item.session]); });
  const item = { variantId: '123', sku: 'TS-CH-18', quantity: 1, session: 's-abc' };
  await b.embed.add(item);
  assert.deepStrictEqual(seen, [['a', item], ['b', 's-abc']]);
  off();
  off();
  const bad = h.on('add', () => { throw new Error('out of stock'); });
  await assert.rejects(b.embed.add(item), /out of stock/);
  bad();
  h.dispose();
  await assert.rejects(b.embed.add(item), /no add to bag handler/);
});

test('event and close listeners; a throwing one does not stop the others', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser();
  const events = [];
  let closes = 0;
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => { console.warn = warn; });
  const h = await loadTryOn({ host: 'try.example.com', onClose: () => { closes++; } });
  h.on('event', () => { throw new Error('analytics down'); });
  const off = h.on('event', (e) => events.push(e));
  b.embed.handlers.event.forEach((fn) => fn({ name: 'piece_tried', sku: 'TS-CH-18' }));
  b.embed.handlers.close.forEach((fn) => fn());
  off();
  b.embed.handlers.event.forEach((fn) => fn({ name: 'photo_made', sku: null }));
  assert.deepStrictEqual(events, [{ name: 'piece_tried', sku: 'TS-CH-18' }]);
  assert.strictEqual(closes, 1);
  assert.throws(() => h.on('added', () => {}), (e) => e.code === 'bad_event');
  assert.throws(() => h.on('add', null), (e) => e.code === 'bad_handler');
});

test('a theme that already has the script tag is reused, nothing injected', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser({ existing: true });
  const h = await loadTryOn({ host: 'try.example.com' });
  h.open('X1');
  assert.strictEqual(b.appended.length, 0);
  assert.deepStrictEqual(b.embed.opened, [{ sku: 'X1' }]);
});

test('a script that fails to load rejects, is removed, and a later call tries again', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser({ behaviour: 'error' });
  await assert.rejects(loadTryOn({ host: 'try.example.com' }), (e) => e.code === 'load_failed' && /script-src/.test(e.message));
  assert.strictEqual(b.appended[0].parentNode, null);
  fakeBrowser({ behaviour: 'no-api' });
  await assert.rejects(loadTryOn({ host: 'try.example.com' }), (e) => e.code === 'not_started');
  fakeBrowser({ behaviour: 'hang' });
  await assert.rejects(loadTryOn({ host: 'try.example.com', timeoutMs: 20 }), (e) => e.code === 'timeout');
  fakeBrowser();
  const h = await loadTryOn({ host: 'other.example.com' });
  assert.strictEqual(h.origin, 'https://other.example.com');
});

test('bad options reject before touching the page', async (t) => {
  t.after(cleanup);
  const b = fakeBrowser();
  await assert.rejects(loadTryOn({ host: 'try.example.com', platform: 'magento' }), (e) => e.code === 'bad_platform');
  await assert.rejects(loadTryOn({}), (e) => e.code === 'bad_host');
  assert.strictEqual(b.appended.length, 0);
});

test('the ESM entry exports the same functions', async () => {
  const m = await import('../tryon.mjs');
  assert.strictEqual(m.loadTryOn, loadTryOn);
  assert.strictEqual(m.tryOnUrl, tryOnUrl);
  assert.strictEqual(m.VERSION, require('../package.json').version);
});

test('cli: ateliq tryon prints the line and the app link, offline', () => {
  const { execFileSync, spawnSync } = require('node:child_process');
  const bin = require('node:path').join(__dirname, '..', 'bin', 'ateliq.js');
  const out = JSON.parse(execFileSync(process.execPath, [bin, 'tryon', 'try.example.com', 'TS-CH-18', '--platform=custom', '--json'], { encoding: 'utf8' }));
  assert.deepStrictEqual(out, {
    embed: '<script src="https://try.example.com/embed.js" data-platform="custom" defer></script>',
    app_url: 'https://try.example.com/w?handle=TS-CH-18',
  });
  const bad = spawnSync(process.execPath, [bin, 'tryon', 'try.example.com', '--platform=magento'], { encoding: 'utf8' });
  assert.strictEqual(bad.status, 2);
  assert.match(bad.stderr, /platform must be one of/);
});
