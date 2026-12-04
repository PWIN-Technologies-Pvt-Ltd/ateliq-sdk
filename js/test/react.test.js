'use strict';
// useTryOn with a stand-in React (the package has no React dependency): one component, hooks kept in order,
// effects run after render, cleanups on unmount. Enough to check what the hook asks of the try-on.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

function fakeReact() {
  let slots = [], i = 0, effects = [], rerender = null, queued = false;
  const R = {
    useRef(v) { const k = i++; if (!slots[k]) slots[k] = { current: v }; return slots[k]; },
    useState(v) {
      const k = i++;
      if (!(k in slots)) slots[k] = v;
      return [slots[k], (n) => {
        if (Object.is(slots[k], n)) return;
        slots[k] = n;
        // like React: a state change renders again later, never inside the current render or effect
        if (!queued && rerender) { queued = true; queueMicrotask(() => { queued = false; if (rerender) rerender(); }); }
      }];
    },
    useCallback(fn, deps) { const k = i++; const s = slots[k]; if (s && same(s.deps, deps)) return s.fn; slots[k] = { fn, deps }; return fn; },
    useEffect(fn, deps) {
      const k = i++;
      const s = slots[k];
      if (s && same(s.deps, deps)) return;
      effects.push(() => { if (s && s.cleanup) s.cleanup(); const c = fn(); slots[k] = { deps, cleanup: c }; });
    },
  };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, j) => Object.is(x, b[j]));
  function mount(hook) {
    let out;
    const render = () => { i = 0; out = hook(); const run = effects; effects = []; run.forEach((f) => f()); };
    rerender = render;
    render();
    return {
      get current() { return out; },
      render,
      unmount() { rerender = null; slots.forEach((s) => { if (s && typeof s.cleanup === 'function') s.cleanup(); }); },
    };
  }
  return { R, mount };
}

function withReact(R, fn) {
  const load = Module._load;
  Module._load = function (req, ...rest) { return req === 'react' ? R : load.call(this, req, ...rest); };
  for (const k of Object.keys(require.cache)) if (/react\.cjs$|tryon\.cjs$/.test(k)) delete require.cache[k];
  try { return fn(require('../react.cjs')); } finally { Module._load = load; }
}

function fakePage() {
  const handlers = { add: [], event: [], close: [] };
  const opened = [];
  global.window = { Ateliq: { open: (o) => opened.push(o), close() {}, scan() {}, on: (n, f) => handlers[n].push(f) } };
  global.document = { createElement: () => ({}), getElementsByTagName: () => [] };
  return { handlers, opened };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('useTryOn: ready after load, latest onAdd called, listeners gone on unmount', async (t) => {
  t.after(() => { delete global.window; delete global.document; });
  const page = fakePage();
  const { R, mount } = fakeReact();
  await withReact(R, async ({ useTryOn }) => {
    const calls = [];
    let onAdd = (item) => calls.push(['first', item.session]);
    const c = mount(() => useTryOn({ host: 'try.example.com', platform: 'custom', onAdd }));
    assert.strictEqual(c.current.ready, false);
    c.current.open('X'); // not ready: nothing happens
    assert.deepStrictEqual(page.opened, []);
    await tick();
    assert.strictEqual(c.current.ready, true);
    assert.strictEqual(c.current.error, null);
    c.current.open({ sku: 'TS-CH-18' });
    assert.deepStrictEqual(page.opened, [{ sku: 'TS-CH-18' }]);
    onAdd = (item) => calls.push(['latest', item.session]);
    c.render();
    await page.handlers.add[0]({ session: 's1' });
    assert.deepStrictEqual(calls, [['latest', 's1']]);
    c.unmount();
    await assert.rejects(page.handlers.add[0]({ session: 's2' }), /no add to bag handler/);
  });
});

test('useTryOn: no onAdd leaves the store cart alone; a bad address comes back as error', async (t) => {
  t.after(() => { delete global.window; delete global.document; });
  const page = fakePage();
  const { R, mount } = fakeReact();
  await withReact(R, async ({ useTryOn }) => {
    const c = mount(() => useTryOn({ host: 'try.example.com', platform: 'shopify' }));
    await tick();
    assert.strictEqual(c.current.ready, true);
    assert.strictEqual(page.handlers.add.length, 0);
  });
  const bad = fakeReact();
  await withReact(bad.R, async ({ useTryOn }) => {
    const d = bad.mount(() => useTryOn({ host: 'http://plain.example.com' }));
    await tick();
    assert.strictEqual(d.current.ready, false);
    assert.strictEqual(d.current.error.code, 'bad_host');
  });
});
